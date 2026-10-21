import { Router } from "express";
import type { Request } from "express";
import { pool } from "@workspace/db";
import { ExecuteTraceCommandBody, GetTraceStateResponse } from "@workspace/api-zod";
import type { Staff, TraceState, TraceCommand } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/authMiddleware";
import { applyCommand, DomainError, initialLedger, type Ledger } from "../lib/trace-domain";
import { traceCsv } from "../lib/trace-export";
import { ledgerMetadata, lockBusinessTables, readRelationalState, persistRelationalState } from "../lib/trace-storage";
import { audit, sameOrigin } from "../lib/auth";
import { effectivePermissions } from "../lib/permissions";
import { withoutLegacyMoney } from "../lib/official-money-policy";

const router = Router();
router.use("/growertrace", requireAuth);
router.use("/growertrace", sameOrigin);
router.get("/growertrace/summary", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!req.user!.permissions.includes("read")) {
    res.status(403).json({ error: "لا تملك صلاحية الاطلاع على سجلات التعاونية" });
    return;
  }
  try {
    const result = await pool.query(
      `SELECT
        (SELECT count(*)::integer FROM growers WHERE cooperative_id=$1) AS growers,
        (SELECT count(*)::integer FROM deliveries WHERE cooperative_id=$1) AS deliveries,
        (SELECT count(*)::integer FROM shipments WHERE cooperative_id=$1) AS shipments`,
      [req.user!.cooperativeId],
    );
    res.json(result.rows[0]);
  } catch (error) {
    req.log.error({ err: error }, "Could not load cooperative counts");
    res.status(500).json({ error: "تعذر تحميل الأعداد من قاعدة البيانات. يرجى إعادة المحاولة." });
  }
});
// All ledger mutations are serialized on one row, including idempotency keys,
// payment balance checks and shipment allocations. This prevents overspending
// or over-allocation across simultaneous requests.
async function withLedger<T>(req: Request, action: (s: Ledger, user: Staff) => T, command?: TraceCommand) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tenant = req.user!.cooperativeId;
    // Same lock order as account administration: disablement/permission changes
    // cannot race a command that has already loaded an older identity.
    await client.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [tenant]);
    const membership = await client.query("SELECT * FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2 AND active=true", [req.user!.id,tenant]);
    const member = membership.rows[0];
    if (!member) throw new DomainError("الحساب غير مفعل",403);
    const user: Staff = {id:member.user_id,name:member.name,role:member.role,cooperativeId:tenant,permissions:effectivePermissions(member.role,member.permissions)};
    if (!user.permissions!.includes("read")) throw new DomainError("لا تملك صلاحية الاطلاع",403);
    await client.query("INSERT INTO trace_ledgers(id,data) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING", [tenant,JSON.stringify(ledgerMetadata(initialLedger()))]);
    const result = await client.query("SELECT data FROM trace_ledgers WHERE id=$1 FOR UPDATE",[tenant]);
    await lockBusinessTables(client);
    let s = await readRelationalState(client,result.rows[0].data,tenant);
    if (command) {
      const before = structuredClone(s);
      applyCommand(s,user,command);
      await persistRelationalState(client,before,s,tenant);
      for (const event of s.audit.slice(before.audit.length)) {
        await audit(client,{id:user.id,name:user.name,cooperativeId:tenant},event.action,"business",event.entityId,event.before ?? null,event.after ?? {details:event.details});
      }
      // Project from persisted rows, not transient UUIDs or rounded SQL inputs.
      s = await readRelationalState(client,ledgerMetadata(s),tenant);
    }
    const output = action(s,user);
    await client.query("UPDATE trace_ledgers SET data=$1::jsonb WHERE id=$2",[JSON.stringify(ledgerMetadata(s)),tenant]);
    await client.query("COMMIT");
    return output;
  } catch(error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
export function publicState(s: Ledger, user: Staff): TraceState {
  const { requests: _requests, ...state } = structuredClone(s);
  // Official Payments has its own source-only endpoint. Legacy finance is not public.
  state.prices = [];
  state.payments = [];
  state.audit = state.audit.map(event => {
    const safe = withoutLegacyMoney(event);
    if (safe.before == null) delete safe.before;
    if (safe.after == null) delete safe.after;
    return safe;
  });
  for (const d of state.deliveries) {
    delete d.amount; delete d.currency; delete d.unitPrice; delete d.pricingId;
  }
  const has = (p: string) => user.permissions!.includes(p);
  if (!has("admin")) { state.staff = []; state.audit = []; }
  if (!has("finance") && !has("admin")) state.payments = [];
  if (!has("approval") && !has("finance") && !has("admin")) {
    state.prices = [];
    for (const d of state.deliveries) {
      delete d.amount; delete d.currency; delete d.unitPrice; delete d.pricingId;
    }
  }
  if (!has("shipping") && !has("admin")) { state.buyers = []; state.shipments = []; }
  return GetTraceStateResponse.parse({...state, currentUser:user});
}
function fail(res: import("express").Response, req: Request, error: unknown) {
  if (error instanceof DomainError) return res.status(error.status).json({error:error.message});
  req.log.error({err:error},"GrowerTrace operation failed");
  return res.status(500).json({error:"تعذر حفظ العملية. لم يتم تأكيدها؛ يرجى إعادة المحاولة"});
}
router.get("/growertrace/state", async (req,res) => {
  res.set("Cache-Control","no-store");
  try { res.json(await withLedger(req,publicState)); }
  catch(e) { fail(res,req,e); }
});
router.post("/growertrace/commands", async (req,res) => {
  res.set("Cache-Control","no-store");
  try {
    // Reject cross-site form/fetch mutations, including credentialed CORS.
    const origin = req.get("origin");
    const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
    if (!origin || new URL(origin).host !== host) throw new DomainError("مصدر الطلب غير مسموح",403);
    if (!req.is("application/json")) throw new DomainError("صيغة الطلب غير صالحة");
    const parsed = ExecuteTraceCommandBody.safeParse(req.body);
    if (!parsed.success || !/^[0-9a-f-]{36}$/i.test(parsed.data.requestId) || !Number.isInteger(parsed.data.version)) throw new DomainError("طلب غير صالح");
    res.json(await withLedger(req,publicState,parsed.data));
  } catch(e) { fail(res,req,e); }
});
router.get("/growertrace/exports/:kind/:id", async(req,res) => {
  try {
    const {kind,id} = req.params;
    const csv = await withLedger(req,(s,user) => {
      if (!user.permissions!.includes("export") || !user.permissions!.includes(kind === "shipment" ? "shipping" : "finance"))
        throw new DomainError("لا تملك صلاحية تصدير هذه البيانات",403);
      return traceCsv(s,String(kind),String(id));
    });
    res.set({"Content-Type":"text/csv; charset=utf-8","Cache-Control":"no-store",
      "Content-Disposition":`attachment; filename="growertrace-${kind === "shipment" ? "shipment" : "statement"}.csv"`});
    res.send(csv);
  } catch(e) { fail(res,req,e); }
});
export default router;

import { Router } from "express";
import type { Request } from "express";
import { pool } from "@workspace/db";
import { ExecuteTraceCommandBody, GetTraceStateResponse } from "@workspace/api-zod";
import type { Staff, TraceState, TraceCommand } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/authMiddleware";
import { applyCommand, DomainError, initialLedger, type Ledger } from "../lib/trace-domain";
import { traceCsv } from "../lib/trace-export";
import { ledgerMetadata, lockBusinessTables, readRelationalState, persistRelationalState } from "../lib/trace-storage";

const router = Router();
router.use("/growertrace", requireAuth);
// All ledger mutations are serialized on one row, including idempotency keys,
// payment balance checks and shipment allocations. This prevents overspending
// or over-allocation across simultaneous requests.
async function withLedger<T>(req: Request, action: (s: Ledger, user: Staff) => T, command?: TraceCommand) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO trace_ledgers(id,data) VALUES(1,$1::jsonb) ON CONFLICT DO NOTHING", [JSON.stringify(ledgerMetadata(initialLedger()))]);
    const result = await client.query("SELECT data FROM trace_ledgers WHERE id=1 FOR UPDATE");
    await lockBusinessTables(client);
    let s = await readRelationalState(client,result.rows[0].data);
    const auth = req.user!;
    let user = s.staff.find(u => u.id === auth.id);
    if (!user) {
      user = {id:auth.id,name:[auth.firstName,auth.lastName].filter(Boolean).join(" ") || auth.email || auth.id,role:s.staff.length ? "pending" : "admin"};
      s.staff.push(user);
      s.version += 1;
      s.audit.push({id:crypto.randomUUID(),action:"staffJoined",entityId:user.id,actor:user.name,at:new Date().toISOString(),details:user.role});
      // Persist new pending staff so an administrator can approve them even
      // though their operational-state request is forbidden below.
      await client.query("UPDATE trace_ledgers SET data=$1::jsonb WHERE id=1",[JSON.stringify(ledgerMetadata(s))]);
      if (user.role === "pending") {
        await client.query("COMMIT");
        throw new DomainError("الحساب بانتظار تفعيل صلاحياته من مدير التعاونية",403);
      }
    }
    if (user.role === "pending") throw new DomainError("الحساب بانتظار موافقة مدير التعاونية",403);
    if (command) {
      const before = structuredClone(s);
      applyCommand(s,user,command);
      await persistRelationalState(client,before,s);
      // Project from persisted rows, not transient UUIDs or rounded SQL inputs.
      s = await readRelationalState(client,ledgerMetadata(s));
    }
    const output = action(s,user);
    await client.query("UPDATE trace_ledgers SET data=$1::jsonb WHERE id=1",[JSON.stringify(ledgerMetadata(s))]);
    await client.query("COMMIT");
    return output;
  } catch(error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
function publicState(s: Ledger, user: Staff): TraceState {
  const { requests: _requests, ...state } = s;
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
    const csv = await withLedger(req,(s) => traceCsv(s,String(kind),String(id)));
    res.set({"Content-Type":"text/csv; charset=utf-8","Cache-Control":"no-store",
      "Content-Disposition":`attachment; filename="growertrace-${kind === "shipment" ? "shipment" : "statement"}.csv"`});
    res.send(csv);
  } catch(e) { fail(res,req,e); }
});
export default router;

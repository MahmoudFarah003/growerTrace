import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { z } from "zod";
import { pool, type PoolClient } from "@workspace/db";
import { requirePermission } from "../middlewares/authMiddleware";
import { applicationOrigin, audit, issueToken, normalizeEmail, revokeSessions, transaction } from "../lib/auth";
import { allPermissions, effectivePermissions, rolePermissions, roles } from "../lib/permissions";
import { withoutLegacyMoney } from "../lib/official-money-policy";

const router: IRouter = Router();
router.use("/admin", requirePermission("admin"));
const name = z.string().trim().min(1).max(200);
const permissionList = z.array(z.enum(allPermissions)).max(allPermissions.length);
const employee = z.object({
  email: z.string().trim().email().max(254).transform(normalizeEmail),
  name, role: z.enum(roles), permissions: permissionList.optional(),
}).strict();
const change = z.object({
  name: name.optional(), role: z.enum(roles).optional(), permissions: permissionList.optional(), active: z.boolean().optional(),
}).strict().refine(x => Object.keys(x).length > 0);
const profile = z.object({
  name, profile: z.record(z.string().max(50), z.string().max(1000)).refine(x => Object.keys(x).length <= 30),
}).strict();
class AdminError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
async function adminTransaction<T>(actor: Express.User, fn: (c: PoolClient) => Promise<T>) {
  return transaction(async c => {
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [actor.cooperativeId]);
    const { rows } = await c.query("SELECT role,active FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2", [actor.id, actor.cooperativeId]);
    if (!rows[0]?.active || rows[0].role !== "admin") throw new AdminError("غير مصرح", 403);
    return fn(c);
  });
}
function requestedPermissions(role: string, custom?: string[]) {
  if (role !== "admin" && custom?.includes("admin")) throw new AdminError("صلاحية الإدارة تتطلب دور المدير");
  return effectivePermissions(role, custom ?? [...(rolePermissions[role] ?? [])]);
}
function employeeView(row: Record<string, any>) {
  return { userId: row.user_id, email: row.email, name: row.name, role: row.role,
    permissions: effectivePermissions(row.role, row.permissions), active: row.active, hasPassword: row.has_password };
}
router.get("/admin/cooperative", async (req, res) => {
  const { rows } = await pool.query("SELECT id,name,profile FROM cooperatives WHERE id=$1", [req.user!.cooperativeId]);
  res.json({ cooperative: rows[0] });
});
router.patch("/admin/cooperative", async (req, res) => {
  const parsed = profile.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "بيانات تعاونية غير صالحة" }); return; }
  const cooperative = await adminTransaction(req.user!, async c => {
    const before = await c.query("SELECT id,name,profile FROM cooperatives WHERE id=$1", [req.user!.cooperativeId]);
    const { rows } = await c.query("UPDATE cooperatives SET name=$1,profile=$2 WHERE id=$3 RETURNING id,name,profile",
      [parsed.data.name, JSON.stringify(parsed.data.profile), req.user!.cooperativeId]);
    await audit(c, req.user!, "cooperative.update", "cooperative", String(req.user!.cooperativeId), before.rows[0], rows[0]);
    return rows[0];
  });
  res.json({ cooperative });
});
router.get("/admin/employees", async (req, res) => {
  const { rows } = await pool.query(`SELECT m.*,c.email,(c.password_hash IS NOT NULL) AS has_password
    FROM cooperative_memberships m LEFT JOIN credentials c ON c.user_id=m.user_id
    WHERE m.cooperative_id=$1 ORDER BY m.name,m.user_id`, [req.user!.cooperativeId]);
  res.json({ employees: rows.map(employeeView) });
});
router.post("/admin/employees", async (req, res) => {
  const parsed = employee.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "بيانات موظف غير صالحة" }); return; }
  const input = parsed.data;
  const permissions = requestedPermissions(input.role, input.permissions);
  const userId = crypto.randomUUID();
  const token = await adminTransaction(req.user!, async c => {
    // No matching-email identity merge: all new accounts get a new stable identity.
    await c.query("INSERT INTO users(id,first_name) VALUES($1,$2)", [userId, input.name]);
    await c.query("INSERT INTO credentials(user_id,email) VALUES($1,$2)", [userId, input.email]);
    await c.query(`INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions)
      VALUES($1,$2,$3,$4,$5)`, [userId, req.user!.cooperativeId, input.name, input.role, JSON.stringify(permissions)]);
    await audit(c, req.user!, "employee.create", "account", userId, null,
      { email: input.email, name: input.name, role: input.role, permissions, active: true });
    return issueToken(c, userId, "activation");
  });
  res.status(201).json({ userId, activationUrl: `${applicationOrigin(req)}/activate#token=${token}` });
});
router.patch("/admin/employees/:userId", async (req, res) => {
  const parsed = change.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "بيانات موظف غير صالحة" }); return; }
  await adminTransaction(req.user!, async c => {
    const { rows } = await c.query("SELECT * FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2 FOR UPDATE",
      [req.params.userId, req.user!.cooperativeId]);
    const before = rows[0];
    if (!before) throw new AdminError("الموظف غير موجود", 404);
    const next = { ...before, ...parsed.data };
    next.permissions = requestedPermissions(next.role, parsed.data.permissions ??
      (parsed.data.role && parsed.data.role !== before.role ? undefined : before.permissions));
    if (before.active && before.role === "admin" && (!next.active || next.role !== "admin")) {
      const count = await c.query(`SELECT count(*)::int AS n FROM cooperative_memberships m
        JOIN credentials c ON c.user_id=m.user_id
        WHERE m.cooperative_id=$1 AND m.role='admin' AND m.active=true
        AND c.password_hash IS NOT NULL AND m.user_id<>$2`, [req.user!.cooperativeId, before.user_id]);
      if (count.rows[0].n < 1) throw new AdminError("يجب إبقاء مدير مفعّل يستطيع تسجيل الدخول. أكمل تفعيل المدير البديل أولاً", 409);
    }
    await c.query("UPDATE cooperative_memberships SET name=$1,role=$2,permissions=$3,active=$4 WHERE user_id=$5",
      [next.name, next.role, JSON.stringify(next.permissions), next.active, before.user_id]);
    await revokeSessions(c, before.user_id);
    if (!next.active) await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL", [before.user_id]);
    await audit(c, req.user!, "employee.update", "account", before.user_id, before, next);
  });
  res.json({ ok: true });
});
router.post("/admin/employees/:userId/reset", async (req, res) => {
  const token = await adminTransaction(req.user!, async c => {
    const { rows } = await c.query("SELECT * FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2 FOR UPDATE",
      [req.params.userId, req.user!.cooperativeId]);
    if (!rows[0]) throw new AdminError("الموظف غير موجود", 404);
    if (!rows[0].active) throw new AdminError("يجب تفعيل الحساب أولاً");
    const credentials = await c.query("UPDATE credentials SET password_hash=NULL WHERE user_id=$1 RETURNING user_id", [req.params.userId]);
    if (!credentials.rowCount) throw new AdminError("يجب ربط الهوية بواسطة المشغل الموثوق أولاً", 409);
    await revokeSessions(c, String(req.params.userId));
    await audit(c, req.user!, "employee.reset", "account", String(req.params.userId), null, null);
    return issueToken(c, String(req.params.userId), "reset");
  });
  res.json({ activationUrl: `${applicationOrigin(req)}/activate#token=${token}` });
});
router.get("/admin/audit", async (req, res) => {
  const { rows } = await pool.query(`SELECT id,cooperative_id AS "cooperativeId",actor_id AS "actorId",
    actor_name AS "actorName",action,entity_type AS "entityType",entity_id AS "entityId",before,after,created_at AS "createdAt"
    FROM structured_audit WHERE cooperative_id=$1 ORDER BY id DESC LIMIT 200`, [req.user!.cooperativeId]);
  res.json({ events: rows.map(withoutLegacyMoney) });
});
router.use((error: any, _req: unknown, res: import("express").Response, next: import("express").NextFunction) => {
  if (error instanceof AdminError) { res.status(error.status).json({ error: error.message }); return; }
  if (error?.code === "23505") { res.status(409).json({ error: "تعذر إنشاء الحساب بهذه البيانات" }); return; }
  next(error);
});
export default router;

import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { pool } from "@workspace/db";
import { randomUUID } from "node:crypto";
import { RegisterAccountBody, ChangeOwnPasswordBody } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/authMiddleware";
import { managerSetupStatus } from "../lib/manager-setup";
import { hasCredentialedAdmin } from "../lib/manager-setup";
import {
  audit, clearSession, createSession, dummyHash, getSessionId, hashPassword, hashToken,
  loadIdentity, normalizeEmail, passwordIsValid, revokeSessions, setSessionCookie, transaction, verifyPassword,
} from "../lib/auth";

const router: IRouter = Router();
router.get("/auth/setup-status", async (_req,res) => { res.json(await managerSetupStatus(1)); });
// Legacy verification URLs no longer initiate Replit sign-in.
router.get(["/auth/setup/replit","/auth/setup/replit/callback"], (_req,res) => { res.redirect("/login"); });
router.post("/auth/setup", (_req,res) => { res.status(410).json({error:"استخدم البريد الإلكتروني وكلمة المرور لتسجيل الدخول."}); });
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "محاولات كثيرة، حاول لاحقاً" },
});
const failure = { error: "تعذر تسجيل الدخول أو استخدام الرابط" };
router.post("/auth/change-password", requireAuth, authLimiter, async (req,res) => {
  const parsed = ChangeOwnPasswordBody.strict().safeParse(req.body);
  if (!parsed.success || !passwordIsValid(parsed.data.newPassword) || Buffer.byteLength(parsed.data.currentPassword,"utf8")>72) {
    res.status(400).json({error:"أدخل كلمة المرور الحالية وجديدة من 12 حرفاً على الأقل و72 بايت كحد أقصى."}); return;
  }
  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    res.status(400).json({error:"اختر كلمة مرور جديدة تختلف عن الحالية."}); return;
  }
  const actor = req.user!;
  const sid = await transaction(async c => {
    const member = (await c.query("SELECT active FROM cooperative_memberships WHERE user_id=$1 FOR UPDATE",[actor.id])).rows[0];
    const credential = (await c.query("SELECT password_hash FROM credentials WHERE user_id=$1 FOR UPDATE",[actor.id])).rows[0];
    if (!member?.active || !credential?.password_hash || !await verifyPassword(currentPassword,credential.password_hash)) return null;
    const passwordHash = await hashPassword(newPassword);
    await c.query("UPDATE credentials SET password_hash=$1 WHERE user_id=$2",[passwordHash,actor.id]);
    await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL",[actor.id]);
    await revokeSessions(c,actor.id);
    await audit(c,actor,"password.change","account",actor.id,null,null);
    return createSession(actor.id,c);
  });
  if (!sid) { res.status(400).json({error:"كلمة المرور الحالية غير صحيحة، أو الحساب غير نشط."}); return; }
  setSessionCookie(res,sid);
  res.json({ok:true});
});
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "طلبات كثيرة، حاول لاحقاً" },
});
router.post("/auth/register", registrationLimiter, async (req, res) => {
  const parsed = RegisterAccountBody.strict().safeParse(req.body);
  if (!parsed.success || !parsed.data.name.trim() || !passwordIsValid(parsed.data.password)) {
    res.status(400).json({ error: "تحقق من الاسم والبريد وكلمة المرور: 12 حرفاً على الأقل و72 بايت كحد أقصى" });
    return;
  }
  const email = normalizeEmail(parsed.data.email);
  const name = parsed.data.name.trim();
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    const available = await transaction(async c => {
      // This is the existing cooperative's entry screen, not tenant onboarding.
      // Never accept a client-supplied tenant, role, permission or stable ID.
      const coop = await c.query("SELECT id FROM cooperatives WHERE id=1 FOR UPDATE");
      if (!coop.rowCount) return false;
      if (!await hasCredentialedAdmin(c, 1)) return "setup-required";
      const existing = await c.query(`SELECT 1 FROM credentials WHERE email=$1
        UNION ALL SELECT 1 FROM users WHERE lower(trim(email))=$1 LIMIT 1`, [email]);
      // Preserve old identities and credentials, and avoid exposing account existence.
      if (existing.rowCount) return true;
      const id = randomUUID();
      await c.query("INSERT INTO users(id,first_name) VALUES($1,$2)", [id,name]);
      await c.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)", [id,email,passwordHash]);
      await c.query(`INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions,active)
        VALUES($1,1,$2,'pending','[]'::jsonb,true)`, [id,name]);
      await audit(c,{id,name,cooperativeId:1},"account.request","account",id,null,
        {name,email,role:"pending",permissions:[],identityVerified:false});
      return true;
    });
    if (available === "setup-required") { res.status(409).json({ error: "يجب إكمال إعداد مدير التعاونية أولاً" }); return; }
    if (!available) { res.status(503).json({ error: "إعداد التعاونية غير مكتمل. تواصل مع مسؤول النظام" }); return; }
    res.status(202).json({ok:true});
  } catch (error) {
    // Concurrent administrative creation with the same normalized email is
    // indistinguishable from an existing account; never modify that account.
    if ((error as {code?:string})?.code === "23505") { res.status(202).json({ok:true}); return; }
    throw error;
  }
});
router.get("/auth/user", (req, res) => { res.json({ user: req.user ?? null }); });
router.post("/auth/login", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? normalizeEmail(req.body.email) : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || email.length > 254 || !password || Buffer.byteLength(password) > 72) {
    res.status(401).json(failure); return;
  }
  const { rows } = await pool.query("SELECT user_id,password_hash FROM credentials WHERE email=$1", [email]);
  const credential = rows[0];
  const valid = await verifyPassword(password, credential?.password_hash ?? dummyHash);
  if (!valid || !credential?.password_hash) { res.status(401).json(failure); return; }
  const sid = await transaction(async c => {
    // Lock credentials so resets/disables cannot race a freshly issued session.
    const membership = await c.query("SELECT active FROM cooperative_memberships WHERE user_id=$1 FOR UPDATE", [credential.user_id]);
    const { rows } = await c.query("SELECT password_hash FROM credentials WHERE user_id=$1 FOR UPDATE", [credential.user_id]);
    if (!membership.rows[0]?.active || rows[0]?.password_hash !== credential.password_hash) return null;
    const oldSid = getSessionId(req);
    if (oldSid) await c.query("DELETE FROM sessions WHERE sid=$1", [hashToken(oldSid)]);
    return createSession(credential.user_id, c);
  });
  if (!sid) { res.status(401).json(failure); return; }
  setSessionCookie(res, sid);
  res.json({ user: await loadIdentity(credential.user_id) });
});
router.post("/auth/logout", async (req, res) => {
  await clearSession(res, getSessionId(req));
  res.json({ ok: true });
});
router.post("/auth/password", authLimiter, async (req, res) => {
  const { token, password } = req.body ?? {};
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) || !passwordIsValid(password)) {
    res.status(400).json({ error: "رابط غير صالح أو كلمة مرور غير مناسبة (12 حرفاً على الأقل، 72 بايت كحد أقصى)" }); return;
  }
  const passwordHash = await hashPassword(password);
  const ok = await transaction(async c => {
    // Consistent lock order with administrator reset: membership, credential, token.
    const lookup = await c.query(`SELECT t.user_id,m.cooperative_id FROM account_tokens t
      JOIN cooperative_memberships m ON m.user_id=t.user_id WHERE t.token_hash=$1`, [hashToken(token)]);
    const userId = lookup.rows[0]?.user_id;
    if (!userId) return false;
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [lookup.rows[0].cooperative_id]);
    const membership = await c.query("SELECT * FROM cooperative_memberships WHERE user_id=$1 FOR UPDATE", [userId]);
    if (!membership.rows[0]?.active) return false;
    await c.query("SELECT user_id FROM credentials WHERE user_id=$1 FOR UPDATE", [userId]);
    const consumed = await c.query(`UPDATE account_tokens SET consumed_at=now()
      WHERE token_hash=$1 AND purpose IN ('activation','reset')
      AND consumed_at IS NULL AND expires_at>now() RETURNING user_id`, [hashToken(token)]);
    if (!consumed.rowCount) return false;
    await c.query("UPDATE credentials SET password_hash=$1 WHERE user_id=$2", [passwordHash, userId]);
    await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL", [userId]);
    await revokeSessions(c, userId);
    const m = membership.rows[0];
    await audit(c, { id: userId, name: m.name, cooperativeId: m.cooperative_id }, "password.set", "account", userId, null, null);
    return true;
  });
  if (!ok) { res.status(400).json(failure); return; }
  await clearSession(res, getSessionId(req));
  res.json({ ok: true });
});
export default router;

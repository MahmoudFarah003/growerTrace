import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { pool, type PoolClient } from "@workspace/db";
import type { Request, Response, NextFunction } from "express";
import { effectivePermissions } from "./permissions";

export const SESSION_COOKIE = "sid";
export const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
// A real bcrypt hash keeps nonexistent-account verification on the same expensive path.
export const dummyHash = bcrypt.hashSync("not-a-real-account-password", 12);
export const passwordIsValid = (p: unknown): p is string =>
  typeof p === "string" && p.length >= 12 && p.length <= 128 && Buffer.byteLength(p, "utf8") <= 72;

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally { c.release(); }
}

export async function loadIdentity(userId: string): Promise<Express.User | null> {
  const { rows } = await pool.query(`SELECT u.id, c.email, u.first_name, u.last_name,
    u.profile_image_url, m.name, m.role, m.cooperative_id, m.permissions, coop.name AS cooperative_name
    FROM users u JOIN cooperative_memberships m ON m.user_id=u.id
    JOIN credentials c ON c.user_id=u.id
    JOIN cooperatives coop ON coop.id=m.cooperative_id
    WHERE u.id=$1 AND m.active=true AND c.password_hash IS NOT NULL`, [userId]);
  const r = rows[0];
  return r ? {
    id: r.id, email: r.email, firstName: r.first_name, lastName: r.last_name,
    profileImageUrl: r.profile_image_url, name: r.name, role: r.role,
    cooperativeId: r.cooperative_id, cooperativeName:r.cooperative_name, permissions: effectivePermissions(r.role, r.permissions),
  } : null;
}
export async function createSession(userId: string, c: PoolClient): Promise<string> {
  const sid = crypto.randomBytes(32).toString("hex");
  await c.query("INSERT INTO sessions(sid,sess,expire) VALUES($1,$2,$3)", [
    hashToken(sid), JSON.stringify({ userId, kind: "password" }), new Date(Date.now() + SESSION_TTL),
  ]);
  return sid;
}
export async function getSession(sid: string): Promise<{userId: string} | null> {
  const { rows } = await pool.query("SELECT sess FROM sessions WHERE sid=$1 AND expire > now()", [hashToken(sid)]);
  const data = rows[0]?.sess;
  return data?.kind === "password" && typeof data.userId === "string" ? data : null;
}
export async function deleteSession(sid: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE sid=$1", [hashToken(sid)]);
}
export async function revokeSessions(c: PoolClient, userId: string): Promise<void> {
  await c.query("DELETE FROM sessions WHERE sess->>'userId'=$1 OR sess->'user'->>'id'=$1", [userId]);
}
export function getSessionId(req: Request): string | undefined {
  const sid = req.cookies?.[SESSION_COOKIE];
  return typeof sid === "string" && /^[a-f0-9]{64}$/.test(sid) ? sid : undefined;
}
const cookieOptions = { path: "/", httpOnly: true, secure: true, sameSite: "strict" as const };
export function setSessionCookie(res: Response, sid: string) {
  res.cookie(SESSION_COOKIE, sid, { ...cookieOptions, maxAge: SESSION_TTL });
}
export async function clearSession(res: Response, sid?: string) {
  if (sid) await deleteSession(sid);
  res.clearCookie(SESSION_COOKIE, cookieOptions);
}
export function applicationOrigin(req: Request): string {
  if (process.env.APP_ORIGIN) return new URL(process.env.APP_ORIGIN).origin;
  if (process.env.NODE_ENV === "production") throw new Error("APP_ORIGIN must be configured");
  return `${req.protocol}://${req.get("host")}`;
}
export function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("origin") !== applicationOrigin(req) || req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "طلب غير مسموح من هذا المصدر" }); return;
  }
  next();
}
export async function issueToken(c: PoolClient, userId: string, purpose: "activation" | "reset") {
  const token = crypto.randomBytes(32).toString("base64url");
  await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL", [userId]);
  await c.query("INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,$3,$4)",
    [hashToken(token), userId, purpose, new Date(Date.now() + 24 * 60 * 60 * 1000)]);
  return token;
}
export async function audit(c: PoolClient, actor: { id: string; name: string; cooperativeId: number },
  action: string, entityType: string, entityId: string, before: unknown, after: unknown) {
  await c.query(`INSERT INTO structured_audit(cooperative_id,actor_id,actor_name,action,entity_type,entity_id,before,after)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [actor.cooperativeId, actor.id, actor.name, action, entityType, entityId,
    before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after)]);
}

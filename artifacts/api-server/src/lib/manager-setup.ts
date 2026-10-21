import crypto from "node:crypto";
import { pool, type PoolClient } from "@workspace/db";
import { z } from "zod";
import { audit, hashPassword, hashToken, normalizeEmail, passwordIsValid, revokeSessions, transaction } from "./auth";

export const ManagerSetupBody = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(254).transform(normalizeEmail),
  password: z.string().refine(passwordIsValid),
}).strict();

export async function hasCredentialedAdmin(c: Pick<PoolClient, "query">, cooperativeId: number) {
  const result = await c.query(`SELECT 1 FROM cooperative_memberships m
    JOIN credentials c ON c.user_id=m.user_id
    WHERE m.cooperative_id=$1 AND m.active=true AND m.role='admin'
    AND c.password_hash IS NOT NULL LIMIT 1`, [cooperativeId]);
  return !!result.rowCount;
}

export async function managerSetupStatus(cooperativeId = 1, token?: string) {
  const result = await pool.query(`SELECT name,
    NOT EXISTS (SELECT 1 FROM cooperative_memberships m JOIN credentials c ON c.user_id=m.user_id
      WHERE m.cooperative_id=cooperatives.id AND m.active=true AND m.role='admin'
      AND c.password_hash IS NOT NULL) AS setup_required FROM cooperatives WHERE id=$1`, [cooperativeId]);
  if (!result.rows[0]) throw new Error("Cooperative setup unavailable");
  let setupVerified = false;
  if (token && result.rows[0].setup_required) {
    const valid = await pool.query(`SELECT 1 FROM account_tokens t
      JOIN cooperative_memberships m ON m.user_id=t.user_id
      WHERE t.token_hash=$1 AND t.purpose='admin_setup' AND t.consumed_at IS NULL AND t.expires_at>now()
      AND m.cooperative_id=$2 AND m.active=true AND m.role='admin'
      AND NOT EXISTS (SELECT 1 FROM credentials c WHERE c.user_id=t.user_id)
      AND NOT EXISTS (SELECT 1 FROM cooperative_memberships a JOIN credentials c ON c.user_id=a.user_id
        WHERE a.cooperative_id=$2 AND a.active=true AND a.role='admin' AND c.password_hash IS NOT NULL)`,
    [hashToken(token), cooperativeId]);
    setupVerified = !!valid.rowCount;
  }
  return { setupRequired: result.rows[0].setup_required, cooperativeName: result.rows[0].name, setupVerified };
}

async function lockEligibleManager(c: PoolClient, userId: string, cooperativeId: number) {
  const coop = await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [cooperativeId]);
  if (!coop.rowCount || await hasCredentialedAdmin(c, cooperativeId)) return false;
  const member = await c.query(`SELECT user_id,name FROM cooperative_memberships
    WHERE user_id=$1 AND cooperative_id=$2 AND active=true AND role='admin' FOR UPDATE`, [userId, cooperativeId]);
  if (!member.rowCount) return false;
  const credentials = await c.query("SELECT user_id FROM credentials WHERE user_id=$1 FOR UPDATE", [userId]);
  return credentials.rowCount ? false : member.rows[0] as { user_id: string; name: string };
}

// Caller owns the serializable transaction and private output file.
export async function issueManagerSetupToken(c: PoolClient, input: {
  userId: string; cooperativeId: number; operatorName: string; reason: string;
}) {
  if (!await lockEligibleManager(c, input.userId, input.cooperativeId)) throw new Error("Manager setup not eligible");
  await c.query(`UPDATE account_tokens SET consumed_at=now() WHERE purpose='admin_setup'
    AND consumed_at IS NULL AND user_id IN
    (SELECT user_id FROM cooperative_memberships WHERE cooperative_id=$1)`, [input.cooperativeId]);
  const token = crypto.randomBytes(32).toString("base64url");
  await c.query(`INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at)
    VALUES($1,$2,'admin_setup',now()+interval '1 hour')`, [hashToken(token), input.userId]);
  await audit(c, { id: `operator:${input.operatorName}`, name: input.operatorName, cooperativeId: input.cooperativeId },
    "operator.manager_setup.issue", "account", input.userId, null,
    { verifiedUserId: input.userId, reason: input.reason });
  return token;
}

export async function completeManagerSetup(body: unknown, cooperativeId = 1): Promise<boolean> {
  const parsed = ManagerSetupBody.safeParse(body);
  if (!parsed.success) return false;
  const { token, name, email, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  try {
    return await transaction(async c => {
      await c.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      // Lookup is not authorization; recheck all claims under locks below.
      const lookup = await c.query("SELECT user_id FROM account_tokens WHERE token_hash=$1 AND purpose='admin_setup'", [hashToken(token)]);
      const userId = lookup.rows[0]?.user_id;
      if (!userId) return false;
      const member = await lockEligibleManager(c, userId, cooperativeId);
      if (!member) return false;
      const claim = await c.query(`SELECT user_id FROM account_tokens WHERE token_hash=$1 AND user_id=$2
        AND purpose='admin_setup' AND consumed_at IS NULL AND expires_at>now() FOR UPDATE`, [hashToken(token), userId]);
      if (!claim.rowCount) return false;
      const collision = await c.query(`SELECT 1 FROM credentials WHERE lower(trim(email))=$1
        UNION ALL SELECT 1 FROM users WHERE lower(trim(email))=$1 AND id<>$2 LIMIT 1`, [email, userId]);
      if (collision.rowCount) return false;
      await c.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)", [userId, email, passwordHash]);
      await c.query("UPDATE cooperative_memberships SET name=$1 WHERE user_id=$2 AND cooperative_id=$3", [name, userId, cooperativeId]);
      await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL", [userId]);
      await revokeSessions(c, userId);
      await audit(c, { id: userId, name, cooperativeId }, "manager_setup.complete", "account", userId,
        { name: member.name }, { name, email, existingIdentity: true });
      return true;
    });
  } catch (error) {
    if (["23505", "40001", "40P01"].includes((error as { code?: string }).code ?? "")) return false;
    throw error;
  }
}

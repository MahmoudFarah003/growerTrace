import crypto from "node:crypto";
import { parseArgs } from "node:util";
import { pool } from "@workspace/db";
import { audit, hashPassword, normalizeEmail, revokeSessions, transaction } from "../lib/auth";

// Trusted workspace operator only. Never expose this as an HTTP route.
// Generates a one-time password in memory; persists only the bcrypt hash.
const {values} = parseArgs({options: {
  "user-id": {type:"string"}, "cooperative-id": {type:"string"}, email: {type:"string"},
}});
async function main() {
try {
  const cooperativeId = Number(values["cooperative-id"]);
  const userId = values["user-id"];
  const email = normalizeEmail(values.email ?? "");
  if (!Number.isSafeInteger(cooperativeId) || cooperativeId<1 || !userId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("Invalid arguments");
  const password = crypto.randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(password);
  await transaction(async c => {
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE",[cooperativeId]);
    const member = (await c.query("SELECT * FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2 FOR UPDATE",[userId,cooperativeId])).rows[0];
    if (!member?.active || member.role!=="admin") throw new Error("Existing active admin required");
    const existing = (await c.query("SELECT password_hash FROM credentials WHERE user_id=$1 FOR UPDATE",[userId])).rows[0];
    if (existing?.password_hash) throw new Error("Refusing to overwrite an existing password");
    // Preserve all business records byte-for-byte, not merely their counts.
    const tables = ["growers","deliveries","payments","buyer_crm","shipments","shipment_deliveries"];
    await c.query(`LOCK TABLE ${tables.join(",")} IN SHARE MODE`);
    const fingerprints = async () => {
      const hashes: string[] = [];
      for (const table of tables) {
        hashes.push((await c.query(`SELECT md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]')) hash FROM ${table} t`)).rows[0].hash);
      }
      return JSON.stringify(hashes);
    };
    const before = await fingerprints();
    await c.query(`INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)
      ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,password_hash=excluded.password_hash
      WHERE credentials.password_hash IS NULL`,[userId,email,passwordHash]);
    await c.query("UPDATE account_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL",[userId]);
    await revokeSessions(c,userId);
    await audit(c,{id:"operator:workspace",name:"مشغّل المشروع",cooperativeId},"operator.password.initialize","account",userId,null,
      {method:"bcrypt",existingIdentityPreserved:true});
    if (before !== await fingerprints()) throw new Error("Business data changed");
  });
  // Explicit one-time operator delivery; never include in application logs or source files.
  process.stdout.write(JSON.stringify({email,temporaryPassword:password,businessDataUnchanged:true})+"\n");
} catch {
  console.error("No changes committed: check existing admin, cooperative, email uniqueness and credential state.");
  process.exitCode=1;
} finally { await pool.end(); }
}
void main();

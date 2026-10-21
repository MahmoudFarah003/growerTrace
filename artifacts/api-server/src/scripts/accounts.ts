import crypto from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { parseArgs } from "node:util";
import { pool } from "@workspace/db";
import { audit, issueToken, normalizeEmail, revokeSessions, transaction } from "../lib/auth";
import { allPermissions } from "../lib/permissions";

// Trusted local operator tool; never mounted as an HTTP route.
const { values } = parseArgs({ options: {
  mode: { type: "string" }, "cooperative-id": { type: "string" },
  "verified-user-id": { type: "string" }, email: { type: "string" }, name: { type: "string" },
  "operator-name": { type: "string" }, reason: { type: "string" },
  output: { type: "string" }, "confirm-verified": { type: "boolean" },
} });
let outputCreated = false;
try {
  const mode = values.mode;
  const cooperativeId = Number(values["cooperative-id"]);
  const email = normalizeEmail(values.email ?? "");
  const origin = process.env.APP_ORIGIN;
  if (!["bootstrap", "link", "recover"].includes(mode ?? "") || !Number.isSafeInteger(cooperativeId) ||
      cooperativeId < 1 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      !values["operator-name"]?.trim() || !values.reason?.trim() ||
      !values.output || !values["confirm-verified"] || !origin || new URL(origin).protocol !== "https:") {
    throw new Error("Invalid operator arguments");
  }
  if (mode !== "bootstrap" && !values["verified-user-id"]) throw new Error("Explicit verified ID required");
  if (mode === "bootstrap" && (!values.name?.trim() || values["verified-user-id"])) throw new Error("Bootstrap requires new identity name");
  // Exclusive creation prevents overwriting arbitrary files or publishing a link to an existing shared file.
  const output = await open(values.output, "wx", 0o600);
  outputCreated = true;
  try {
    await transaction(async c => {
      const coop = await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [cooperativeId]);
      if (!coop.rowCount) throw new Error("Cooperative not found; run migration first");
      let userId = values["verified-user-id"];
      if (mode === "bootstrap") {
        const admins = await c.query("SELECT user_id FROM cooperative_memberships WHERE cooperative_id=$1 AND role='admin'", [cooperativeId]);
        if (admins.rowCount) throw new Error("Existing administrator must be explicitly linked/recovered");
        userId = crypto.randomUUID();
        await c.query("INSERT INTO users(id,first_name) VALUES($1,$2)", [userId, values.name!.trim()]);
        await c.query(`INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions,active)
          VALUES($1,$2,$3,'admin',$4,true)`, [userId, cooperativeId, values.name!.trim(), JSON.stringify(allPermissions)]);
      }
      const member = await c.query(`SELECT m.* FROM cooperative_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.user_id=$1 AND m.cooperative_id=$2 FOR UPDATE OF m`, [userId, cooperativeId]);
      if (!member.rows[0]) throw new Error("Verified identity not present in cooperative");
      if (!member.rows[0].active) throw new Error("Disabled identity must first be reactivated by an administrator");
      if (mode === "recover") {
        const existing = await c.query("UPDATE credentials SET password_hash=NULL WHERE user_id=$1 AND email=$2 RETURNING user_id", [userId, email]);
        if (!existing.rowCount) throw new Error("Recovery requires exact existing ID and email");
      } else {
        await c.query("INSERT INTO credentials(user_id,email) VALUES($1,$2)", [userId, email]);
      }
      await revokeSessions(c, userId!);
      const token = await issueToken(c, userId!, mode === "recover" ? "reset" : "activation");
      await audit(c, { id: `operator:${values["operator-name"]!.trim()}`, name: values["operator-name"]!.trim(), cooperativeId },
        `operator.${mode}`, "account", userId!, null,
        { email, verifiedUserId: userId, reason: values.reason!.trim(), role: member.rows[0].role });
      await output.writeFile(`${new URL(origin).origin}/activate#token=${token}\n`, "utf8");
      await output.sync();
    });
  } finally { await output.close(); }
  console.log("Account operation completed. Private activation link saved to the requested owner-only file. Share securely, then delete it.");
} catch {
  if (outputCreated && values.output) await unlink(values.output).catch(() => {});
  // Do not print database errors: these can contain email, token or credential material.
  console.error("Account operation failed. Check verified identity, exact email, cooperative, mode, unique output path and operator arguments. No account changes committed.");
  process.exitCode = 1;
} finally { await pool.end(); }

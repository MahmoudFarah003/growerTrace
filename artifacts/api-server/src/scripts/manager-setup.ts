import { open, unlink } from "node:fs/promises";
import { parseArgs } from "node:util";
import { pool } from "@workspace/db";
import { transaction } from "../lib/auth";
import { issueManagerSetupToken } from "../lib/manager-setup";

let createdPath: string | undefined;
try {
  const { values } = parseArgs({ strict: true, allowPositionals: false, options: {
    "verified-user-id": { type: "string" }, "cooperative-id": { type: "string" },
    "operator-name": { type: "string" }, reason: { type: "string" },
    output: { type: "string" }, "confirm-verified": { type: "boolean" }, origin: { type: "string" },
  } });
  const userId = values["verified-user-id"]?.trim();
  const cooperativeId = Number(values["cooperative-id"]);
  const operatorName = values["operator-name"]?.trim();
  const reason = values.reason?.trim();
  const origin = new URL(values.origin ?? "");
  // This setup screen is for the existing cooperative, never tenant onboarding.
  if (!userId || cooperativeId !== 1 || !operatorName || operatorName.length > 200 ||
      !reason || reason.length > 1000 || !values.output || !values["confirm-verified"] ||
      origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid operator arguments");
  const output = await open(values.output, "wx", 0o600);
  createdPath = values.output;
  try {
    await output.chmod(0o600);
    await transaction(async c => {
      await c.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      const token = await issueManagerSetupToken(c, { userId, cooperativeId, operatorName, reason });
      await output.writeFile(`${origin.origin}/setup#token=${token}\n`, "utf8");
      await output.sync();
    });
  } finally { await output.close(); }
  console.log("Private manager setup link saved to the requested owner-only file. Share securely, then delete it.");
} catch {
  if (createdPath) await unlink(createdPath).catch(() => {});
  console.error("Manager setup issuance failed. Check verified ID, cooperative, eligibility, HTTPS origin and exclusive output path. No account changes committed.");
  process.exitCode = 1;
} finally { await pool.end(); }

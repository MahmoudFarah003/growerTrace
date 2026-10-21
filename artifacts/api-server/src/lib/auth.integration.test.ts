import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import { pool } from "@workspace/db";
import authRoutes from "../routes/auth";
import adminRoutes from "../routes/admin";
import { authMiddleware } from "../middlewares/authMiddleware";
import { allPermissions } from "./permissions";
import { hashPassword, hashToken, issueToken, transaction } from "./auth";

// Run only against a migrated test database. Fixtures occupy new tenants and are removed.
test("private accounts: tenant boundaries, activation replay/expiry, revocation and last-admin race", async () => {
  const key = crypto.randomUUID();
  const userIds: string[] = [];
  const cooperativeIds: number[] = [];
  const originalOrigin = process.env.APP_ORIGIN;
  const privateDir = await mkdtemp(path.join(tmpdir(), "coop-auth-test-"));
  const app = express();
  app.use(cookieParser(), express.json(), authMiddleware, authRoutes, adminRoutes);
  app.use((_e: unknown, _q: express.Request, s: express.Response, _n: express.NextFunction) => { s.status(500).json({ error: "failed" }); });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as import("node:net").AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  process.env.APP_ORIGIN = origin;
  const call = async (path: string, method = "GET", body?: unknown, sid?: string, requestOrigin: string | null = origin) => {
    const response = await fetch(`${origin}${path}`, { method, headers: {
      ...(requestOrigin ? { Origin: requestOrigin } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(sid ? { Cookie: `sid=${sid}` } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text();
    let data: any; try { data = JSON.parse(text); } catch { data = null; }
    return { status: response.status, data, sid: response.headers.get("set-cookie")?.match(/sid=([^;]+)/)?.[1] };
  };
  try {
    const password = "test-private-password-123";
    const passwordHash = await hashPassword(password);
    for (let i = 0; i < 2; i++) {
      const coop = await pool.query("INSERT INTO cooperatives(name) VALUES($1) RETURNING id", [`auth-test-${key}-${i}`]);
      cooperativeIds.push(coop.rows[0].id);
      const id = crypto.randomUUID(); userIds.push(id);
      await pool.query("INSERT INTO users(id) VALUES($1)", [id]);
      await pool.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)", [id, `${i}-${key}@example.test`, passwordHash]);
      await pool.query("INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions) VALUES($1,$2,'Test admin','admin',$3)",
        [id, cooperativeIds[i], JSON.stringify(allPermissions)]);
    }
    const login = await call("/auth/login", "POST", { email: `0-${key}@EXAMPLE.TEST`, password });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.cooperativeId, cooperativeIds[0]);
    const sid = login.sid!;
    assert.equal((await call("/auth/login", "POST", { email: `0-${key}@example.test`, password: "incorrect-password" })).status, 401);
    assert.equal((await call("/auth/login", "POST", { email: `missing-${key}@example.test`, password: "incorrect-password" })).status, 401);
    assert.equal((await call("/auth/logout", "POST", {}, sid, null)).status, 403);
    assert.equal((await call("/admin/employees", "POST", {}, sid, "https://evil.example")).status, 403);
    assert.equal((await call("/login")).status, 404);
    assert.equal((await call("/callback")).status, 404);
    assert.equal((await call("/admin/employees", "POST", { email: "a@example.test", name: "A", role: "admin" })).status, 401);
    assert.equal((await call(`/admin/employees/${userIds[1]}`, "PATCH", { active: false }, sid)).status, 404);
    assert.equal((await call(`/admin/employees/${userIds[0]}`, "PATCH", { active: false }, sid)).status, 409);
    const created = await call("/admin/employees", "POST", { email: `worker-${key}@example.test`, name: "Worker", role: "receiver", permissions: ["read", "farmers.create"] }, sid);
    assert.equal(created.status, 201);
    const worker = created.data.userId; userIds.push(worker);
    const token = new URL(created.data.activationUrl).hash.slice("#token=".length);
    const stored = await pool.query("SELECT token_hash FROM account_tokens WHERE user_id=$1", [worker]);
    assert.equal(stored.rows[0].token_hash, hashToken(token));
    assert.equal((await call("/auth/password", "POST", { token, password })).status, 200);
    assert.equal((await call("/auth/password", "POST", { token, password })).status, 400);
    const workerLogin = await call("/auth/login", "POST", { email: `worker-${key}@example.test`, password });
    assert.equal((await call("/admin/employees", "GET", undefined, workerLogin.sid)).status, 403);
    await call(`/admin/employees/${worker}/reset`, "POST", {}, sid);
    assert.equal((await call("/auth/user", "GET", undefined, workerLogin.sid)).data.user, null);
    assert.equal((await call("/auth/login", "POST", { email: `worker-${key}@example.test`, password })).status, 401);
    const expired = await transaction(async c => {
      const t = await issueToken(c, worker, "reset");
      await c.query("UPDATE account_tokens SET expires_at=now()-interval '1 second' WHERE token_hash=$1", [hashToken(t)]);
      return t;
    });
    assert.equal((await call("/auth/password", "POST", { token: expired, password })).status, 400);
    const reset = await call(`/admin/employees/${worker}/reset`, "POST", {}, sid);
    const resetToken = new URL(reset.data.activationUrl).hash.slice(7);
    await call("/auth/password", "POST", { token: resetToken, password });
    const activeWorker = await call("/auth/login", "POST", { email: `worker-${key}@example.test`, password });
    await call(`/admin/employees/${worker}`, "PATCH", { active: false }, sid);
    assert.equal((await call("/auth/user", "GET", undefined, activeWorker.sid)).data.user, null);
    await call(`/admin/employees/${worker}`, "PATCH", { active: true, role: "admin" }, sid);
    const admin2 = await call("/auth/login", "POST", { email: `worker-${key}@example.test`, password });
    const races = await Promise.all([
      call(`/admin/employees/${userIds[0]}`, "PATCH", { role: "receiver" }, sid),
      call(`/admin/employees/${worker}`, "PATCH", { role: "receiver" }, admin2.sid),
    ]);
    assert.deepEqual(races.map(r => r.status).sort(), [200, 409]);
    const admins = await pool.query("SELECT count(*)::int n FROM cooperative_memberships WHERE cooperative_id=$1 AND role='admin' AND active", [cooperativeIds[0]]);
    assert.equal(admins.rows[0].n, 1);
    const audit = await pool.query("SELECT * FROM structured_audit WHERE cooperative_id=ANY($1::int[])", [cooperativeIds]);
    assert.ok(audit.rowCount! > 0);
    const serialized = JSON.stringify(audit.rows);
    assert.ok(!serialized.includes(passwordHash));
    assert.ok(!serialized.includes(token));
    assert.ok(!serialized.includes(resetToken));
    // Trusted CLI concurrency: one fresh admin only, no first visitor behavior.
    const bootCoop = await pool.query("INSERT INTO cooperatives(name) VALUES($1) RETURNING id", [`bootstrap-test-${key}`]);
    const bootId = bootCoop.rows[0].id; cooperativeIds.push(bootId);
    const apiRoot = fileURLToPath(new URL("../../", import.meta.url));
    const cli = (args: string[]) => new Promise<{code: number; stdout: string; stderr: string}>(resolve => {
      execFile(path.join(apiRoot, "node_modules/.bin/tsx"), ["src/scripts/accounts.ts", ...args,
        "--cooperative-id", String(bootId), "--operator-name", "Verified test operator",
        "--reason", "Automated verified fixture", "--confirm-verified"],
      { cwd: apiRoot, env: { ...process.env, APP_ORIGIN: "https://test.example" } }, (error, stdout, stderr) => {
        resolve({ code: error ? 1 : 0, stdout, stderr });
      });
    });
    const bootResults = await Promise.all([0, 1].map(i => cli([
      "--mode", "bootstrap", "--name", `Boot ${i}`, "--email", `boot-${i}-${key}@example.test`,
      "--output", path.join(privateDir, `boot-${i}.txt`),
    ])));
    assert.deepEqual(bootResults.map(r => r.code).sort(), [0, 1]);
    assert.ok(bootResults.every(r => !r.stdout.includes("#token=") && !r.stderr.includes("#token=")));
    const bootUsers = await pool.query("SELECT user_id FROM cooperative_memberships WHERE cooperative_id=$1", [bootId]);
    userIds.push(...bootUsers.rows.map(r => r.user_id));
    assert.equal(bootUsers.rowCount, 1);
    const verifiedId = crypto.randomUUID(); userIds.push(verifiedId);
    await pool.query("INSERT INTO users(id) VALUES($1)", [verifiedId]);
    await pool.query("INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions) VALUES($1,$2,'Original display','receiver','[\"read\"]')", [verifiedId, bootId]);
    const linked = await cli(["--mode", "link", "--verified-user-id", verifiedId, "--email", `linked-${key}@example.test`,
      "--output", path.join(privateDir, "linked.txt")]);
    assert.equal(linked.code, 0);
    const unchanged = await pool.query("SELECT name,role,permissions FROM cooperative_memberships WHERE user_id=$1", [verifiedId]);
    assert.deepEqual(unchanged.rows[0], { name: "Original display", role: "receiver", permissions: ["read"] });
    const link = await readFile(path.join(privateDir, "linked.txt"), "utf8");
    assert.ok(link.startsWith("https://test.example/activate#token="));
    const duplicateLink = await cli(["--mode", "link", "--verified-user-id", verifiedId, "--email", `different-${key}@example.test`,
      "--output", path.join(privateDir, "duplicate.txt")]);
    assert.equal(duplicateLink.code, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await transaction(async c => {
      const fixtureUsers = await c.query("SELECT user_id FROM cooperative_memberships WHERE cooperative_id=ANY($1::int[])", [cooperativeIds]);
      for (const row of fixtureUsers.rows) if (!userIds.includes(row.user_id)) userIds.push(row.user_id);
      await c.query("DELETE FROM sessions WHERE sess->>'userId'=ANY($1::text[])", [userIds]);
      await c.query("DELETE FROM account_tokens WHERE user_id=ANY($1::text[])", [userIds]);
      await c.query("DELETE FROM structured_audit WHERE cooperative_id=ANY($1::int[])", [cooperativeIds]);
      await c.query("DELETE FROM credentials WHERE user_id=ANY($1::text[])", [userIds]);
      await c.query("DELETE FROM cooperative_memberships WHERE cooperative_id=ANY($1::int[])", [cooperativeIds]);
      await c.query("DELETE FROM users WHERE id=ANY($1::text[])", [userIds]);
      await c.query("DELETE FROM cooperatives WHERE id=ANY($1::int[])", [cooperativeIds]);
    });
    if (originalOrigin === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = originalOrigin;
    await rm(privateDir, { recursive: true, force: true });
    await pool.end();
  }
});

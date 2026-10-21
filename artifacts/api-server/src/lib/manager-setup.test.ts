import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import cookieParser from "cookie-parser";
import { calculatePKCECodeChallenge } from "openid-client";
import { pool } from "@workspace/db";
import app from "../app";
import { hashToken, transaction, verifyPassword } from "./auth";
import { completeManagerSetup as completeSetup, issueManagerSetupToken, managerSetupStatus as setupStatus } from "./manager-setup";
import { createManagerSetupRouter } from "../routes/manager-setup";
import { createManagerVerification, FLOW_COOKIE, SETUP_COOKIE, type VerificationFlow } from "./manager-verification";

test("manager setup claims only a verified existing identity and preserves legacy records", async () => {
  const ids = Array.from({ length: 5 }, () => randomUUID());
  const [manager, second, collision, foreign, existingLogin] = ids;
  const email = `setup-${manager}@example.test`;
  const password = "Setup-test-password-123";
  const previousOrigin = process.env.APP_ORIGIN;
  const snapshot = async () => JSON.stringify((await pool.query(`SELECT row_to_json(m) AS membership,
    row_to_json(u) AS identity, row_to_json(c) AS credential FROM cooperative_memberships m
    JOIN users u ON u.id=m.user_id LEFT JOIN credentials c ON c.user_id=m.user_id
    WHERE m.user_id<>ALL($1::text[]) ORDER BY m.user_id`, [ids])).rows);
  const original = await snapshot();
  const businessSnapshot = async () => {
    const records: unknown[] = [];
    for (const table of ["growers", "deliveries", "payments", "buyer_crm", "shipments", "shipment_deliveries", "trace_ledgers"]) {
      records.push((await pool.query(`SELECT row_to_json(t) AS record FROM ${table} t ORDER BY row_to_json(t)::text`)).rows);
    }
    records.push((await pool.query("SELECT * FROM structured_audit WHERE entity_id IS NULL OR entity_id<>ALL($1::text[]) ORDER BY id", [ids])).rows);
    return JSON.stringify(records);
  };
  const originalBusiness = await businessSnapshot();
  const cooperativeId = (await pool.query("INSERT INTO cooperatives(name) VALUES('Isolated manager setup test') RETURNING id")).rows[0].id as number;
  const completeManagerSetup = (body: unknown) => completeSetup(body, cooperativeId);
  const managerSetupStatus = () => setupStatus(cooperativeId);
  const testApp = express();
  testApp.use(express.json());
  testApp.use(cookieParser());
  let currentFlow: VerificationFlow;
  const verification = createManagerVerification({
    async authorize(flow) {
      currentFlow = flow;
      assert.match(flow.state, /^[A-Za-z0-9_-]{43}$/);
      assert.match(flow.nonce, /^[A-Za-z0-9_-]{43}$/);
      assert.match(flow.verifier, /^[A-Za-z0-9_-]{43}$/);
      assert.notEqual(flow.state, flow.nonce);
      assert.notEqual(flow.nonce, flow.verifier);
      return new URL(`https://provider.invalid/authorize?${new URLSearchParams({
        state: flow.state, nonce: flow.nonce, code_challenge_method: "S256",
        code_challenge: await calculatePKCECodeChallenge(flow.verifier), redirect_uri: flow.redirectUri,
      })}`);
    },
    async verify(url, flow) {
      assert.equal(flow.nonce, currentFlow.nonce);
      assert.equal(flow.verifier, currentFlow.verifier);
      assert.equal(url.searchParams.get("state"), flow.state);
      if (url.searchParams.get("code") === "bad-nonce") throw new Error("Nonce mismatch");
      return url.searchParams.get("code")!;
    },
  });
  testApp.use("/api", createManagerSetupRouter(cooperativeId, verification));
  testApp.use(app);
  const server = testApp.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.APP_ORIGIN = origin;
  let foreignCoop: number | undefined;
  const call = async (path: string, body?: unknown, requestOrigin = origin, cookie = "") => {
    const response = await fetch(`${origin}/api/auth/${path}`, {
      method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Origin: requestOrigin, Cookie: cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
  };
  const tokenFor = async (userId: string, purpose = "admin_setup", expired = false) => {
    const token = randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,$3,$4)",
      [hashToken(token), userId, purpose, new Date(Date.now() + (expired ? -60000 : 600000))]);
    return token;
  };
  const body = (token: string) => ({ token, name: "Updated test manager", email: ` ${email.toUpperCase()} `, password });
  try {
    assert.equal((await managerSetupStatus()).setupRequired, true);
    foreignCoop = (await pool.query("INSERT INTO cooperatives(name) VALUES('Setup test cooperative') RETURNING id")).rows[0].id;
    await transaction(async c => {
      for (const id of ids) {
        await c.query("INSERT INTO users(id,first_name,email) VALUES($1,'Original test identity',$2)",
          [id, `legacy-${id}@example.test`]);
        await c.query(`INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,active)
          VALUES($1,$2,'Original test manager','admin',true)`, [id, id === foreign ? foreignCoop : cooperativeId]);
      }
      await c.query("INSERT INTO credentials(user_id,email) VALUES($1,$2)", [existingLogin, `login-${existingLogin}@example.test`]);
    });
    const userBefore = JSON.stringify((await pool.query("SELECT * FROM users WHERE id=$1", [manager])).rows);
    const status = await call("setup-status");
    assert.equal(status.status, 200);
    assert.deepEqual(Object.keys(status.body as object).sort(), ["cooperativeName", "setupRequired", "setupVerified"]);
    assert.equal((status.body as { setupVerified: boolean }).setupVerified, false);
    const begin = async () => {
      const response = await fetch(`${origin}/api/auth/setup/replit`, { redirect: "manual" });
      assert.equal(response.status, 302);
      const cookie = response.headers.get("set-cookie")!;
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /Secure/);
      assert.match(cookie, /SameSite=Lax/);
      const providerUrl = new URL(response.headers.get("location")!);
      assert.equal(providerUrl.searchParams.get("code_challenge_method"), "S256");
      const sid = cookie.split(";")[0];
      const persisted = await pool.query("SELECT sess FROM sessions WHERE sid=$1", [hashToken(sid.split("=")[1])]);
      assert.equal(persisted.rows[0].sess.kind, "manager_setup_verification");
      return { cookie: sid, state: providerUrl.searchParams.get("state")! };
    };
    const finish = (flow: { cookie: string; state: string }, subject: string, state = flow.state) =>
      fetch(`${origin}/api/auth/setup/replit/callback?${new URLSearchParams({ state, code: subject })}`,
        { redirect: "manual", headers: { Cookie: flow.cookie } });
    for (const subject of [randomUUID(), foreign, existingLogin, "bad-nonce"]) {
      const flow = await begin();
      const failed = await finish(flow, subject);
      assert.equal(failed.headers.get("location"), "/setup?verification=failed");
      assert.ok(!failed.headers.get("set-cookie")!.includes(`${SETUP_COOKIE}=`));
      assert.equal((await finish(flow, manager)).headers.get("location"), "/setup?verification=failed");
    }
    const wrongState = await begin();
    assert.equal((await finish(wrongState, manager, "wrong-state")).headers.get("location"), "/setup?verification=failed");
    assert.equal((await finish(wrongState, manager)).headers.get("location"), "/setup?verification=failed");
    const verified = await finish(await begin(), manager);
    assert.equal(verified.headers.get("location"), "/setup");
    const cookies = verified.headers.getSetCookie();
    const setupCookie = cookies.find(value => value.startsWith(`${SETUP_COOKIE}=`))!;
    assert.match(setupCookie, /Path=\/api\/auth;/);
    assert.match(setupCookie, /HttpOnly/);
    assert.match(setupCookie, /Secure/);
    assert.match(setupCookie, /SameSite=Strict/);
    assert.match(setupCookie, /Max-Age=3600/);
    assert.ok(cookies.some(value => value.startsWith(`${FLOW_COOKIE}=`) && value.includes("Expires=")));
    const verifiedStatus = await call("setup-status", undefined, origin, setupCookie.split(";")[0]);
    assert.equal((verifiedStatus.body as { setupVerified: boolean }).setupVerified, true);
    assert.ok(!JSON.stringify(verifiedStatus.body).includes(manager));
    assert.ok(!JSON.stringify(verifiedStatus.body).includes(setupCookie.split("=")[1].split(";")[0]));
    assert.equal((await pool.query("SELECT count(*)::int AS count FROM users WHERE id=ANY($1::text[])", [ids])).rows[0].count, ids.length);
    assert.equal((await call("setup", { ...body("unused"), token: undefined, unexpected: true },
      origin, setupCookie.split(";")[0])).status, 400, "Cookie setup still rejects unknown fields");
    assert.equal((await call("setup", { name: "Manager", email, password: "short" },
      origin, setupCookie.split(";")[0])).cookie, null, "Failed setup preserves cookie");
    const verifiedToken = setupCookie.split("=")[1].split(";")[0];
    await pool.query("UPDATE account_tokens SET consumed_at=now() WHERE token_hash=$1", [hashToken(verifiedToken)]);
    assert.equal(((await call("setup-status", undefined, origin, setupCookie.split(";")[0])).body as { setupVerified: boolean }).setupVerified, false);
    if ((await setupStatus()).setupRequired) {
      assert.equal((await call("register", { name: "Test pending", email, password })).status, 409);
    }
    assert.equal((await call("setup", body(await tokenFor(manager)), "https://foreign.invalid")).status, 403);
    assert.equal(await completeManagerSetup(body(randomBytes(32).toString("base64url"))), false);
    assert.equal(await completeManagerSetup(body(await tokenFor(manager, "admin_setup", true))), false);
    assert.equal(await completeManagerSetup(body(await tokenFor(manager, "activation"))), false);
    assert.equal(await completeManagerSetup(body(await tokenFor(foreign))), false);
    assert.equal(await completeManagerSetup(body(await tokenFor(existingLogin))), false);
    await pool.query("UPDATE cooperative_memberships SET active=false WHERE user_id=$1", [second]);
    assert.equal(await completeManagerSetup(body(await tokenFor(second))), false);
    await pool.query("UPDATE cooperative_memberships SET active=true WHERE user_id=$1", [second]);
    const token = await tokenFor(manager);
    assert.equal(await completeManagerSetup({ ...body(token), password: "short" }), false);
    assert.equal(await completeManagerSetup({ ...body(token), name: " " }), false);
    await pool.query("INSERT INTO sessions(sid,sess,expire) VALUES($1,$2,now()+interval '1 hour')",
      [hashToken(randomUUID()), JSON.stringify({ userId: manager, kind: "password" })]);
    assert.equal((await call("password", { token, password })).status, 400, "Password endpoint cannot consume setup purpose");
    assert.equal((await pool.query("SELECT consumed_at FROM account_tokens WHERE token_hash=$1", [hashToken(token)])).rows[0].consumed_at, null);
    assert.equal(await completeManagerSetup({ ...body(token), cooperativeId: foreignCoop }), false);
    assert.equal(await completeManagerSetup({ ...body(token), email: `legacy-${collision}@example.test` }), false);
    assert.equal(await completeManagerSetup({ ...body(token), email: `login-${existingLogin}@example.test` }), false);
    // Exercise the operator issuance checks inside a rollback-only transaction.
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      const issued = await issueManagerSetupToken(client, { userId: manager, cooperativeId, operatorName: "Test operator", reason: "Verified test fixture" });
      assert.match(issued, /^[A-Za-z0-9_-]{43}$/);
      assert.ok((await client.query("SELECT consumed_at FROM account_tokens WHERE token_hash=$1", [hashToken(token)])).rows[0].consumed_at);
    } finally { await client.query("ROLLBACK"); client.release(); }
    const secondToken = await tokenFor(second);
    // Concurrent claims for one identity are single-use.
    const { token: _token, ...cookieBody } = body(token);
    const results = await Promise.all([
      call("setup", cookieBody, origin, `${SETUP_COOKIE}=${token}`), call("setup", body(token)),
    ]);
    assert.equal(results.filter(result => result.status === 200).length, 1);
    assert.ok(results.every(result => !result.cookie?.includes("sid=")), "Setup never signs in automatically");
    assert.ok(results.find(result => result.status === 200)?.cookie?.includes(`${SETUP_COOKIE}=`), "Successful setup clears setup cookie");
    assert.equal((await managerSetupStatus()).setupRequired, false);
    await assert.rejects(transaction(async c => {
      await c.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      await issueManagerSetupToken(c, { userId: second, cooperativeId, operatorName: "Test operator", reason: "Must refuse second administrator" });
    }), /not eligible/);
    assert.equal(await completeManagerSetup(body(token)), false, "Replay fails");
    assert.equal(await completeManagerSetup({ ...body(secondToken), email: `second-${second}@example.test` }), false, "Outstanding second admin link fails closed");
    const credential = (await pool.query("SELECT * FROM credentials WHERE user_id=$1", [manager])).rows[0];
    assert.equal(credential.email, email);
    assert.ok(await verifyPassword(password, credential.password_hash));
    assert.equal(JSON.stringify((await pool.query("SELECT * FROM users WHERE id=$1", [manager])).rows), userBefore);
    assert.equal((await pool.query("SELECT name FROM cooperative_memberships WHERE user_id=$1", [manager])).rows[0].name, "Updated test manager");
    assert.equal((await pool.query("SELECT 1 FROM credentials WHERE user_id=$1", [second])).rowCount, 0);
    assert.equal((await pool.query("SELECT 1 FROM sessions WHERE sess->>'userId'=$1", [manager])).rowCount, 0);
    const audit = JSON.stringify((await pool.query("SELECT * FROM structured_audit WHERE entity_id=$1", [manager])).rows);
    assert.ok(!audit.includes(token) && !audit.includes(password) && !audit.includes(credential.password_hash));
    assert.ok((await snapshot()) === original, "Original identities and managers must remain untouched");
    assert.ok((await businessSnapshot()) === originalBusiness, "Business, ledger and historical audit snapshots must remain untouched");
    assert.equal((await call("setup", body(token))).cookie, null);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await transaction(async c => {
      await c.query("DELETE FROM structured_audit WHERE entity_id=ANY($1::text[])", [ids]);
      await c.query("DELETE FROM sessions WHERE sess->>'userId'=ANY($1::text[])", [ids]);
      await c.query("DELETE FROM account_tokens WHERE user_id=ANY($1::text[])", [ids]);
      await c.query("DELETE FROM credentials WHERE user_id=ANY($1::text[])", [ids]);
      await c.query("DELETE FROM cooperative_memberships WHERE user_id=ANY($1::text[])", [ids]);
      await c.query("DELETE FROM users WHERE id=ANY($1::text[])", [ids]);
      if (foreignCoop) await c.query("DELETE FROM cooperatives WHERE id=$1", [foreignCoop]);
      await c.query("DELETE FROM cooperatives WHERE id=$1", [cooperativeId]);
    });
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previousOrigin;
    await pool.end();
  }
});

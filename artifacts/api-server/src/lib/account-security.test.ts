import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { pool } from "@workspace/db";
import type { TraceCommand, TraceState } from "@workspace/api-zod";
import app from "../app";
import { hashPassword, hashToken, transaction } from "./auth";
import { allPermissions, rolePermissions } from "./permissions";

// Real HTTP against the production Express stack; only newly allocated tenants
// are written/deleted. Secure cookies are deliberately forwarded manually.
test("account security HTTP regressions", async t => {
  const fixture = randomUUID();
  const tenants: number[] = [];
  const users: string[] = [];
  const password = "account-security-password-123";
  const originalOrigin = process.env.APP_ORIGIN;
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.APP_ORIGIN = origin;
  async function call(path: string, sid?: string, method = "GET", body?: unknown) {
    const response = await fetch(`${origin}/api${path}`, {
      method, headers: { Origin: origin, ...(sid ? { Cookie: `sid=${sid}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    return { status: response.status, text,
      data: response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : null,
      cookie: response.headers.get("set-cookie") ?? "" };
  }
  async function login(index: number) {
    const r = await call("/auth/login", undefined, "POST", { email: `${index}-${fixture}@example.test`, password });
    assert.equal(r.status, 200, r.text);
    assert.match(r.cookie, /;\s*Secure/i);
    const sid = r.cookie.match(/sid=([^;]+)/)?.[1];
    assert.ok(sid);
    return sid;
  }
  async function state(sid: string): Promise<TraceState> {
    const r = await call("/growertrace/state", sid);
    assert.equal(r.status, 200, r.text);
    return r.data;
  }
  async function command(sid: string, action: TraceCommand["action"], payload: Record<string, unknown>) {
    return call("/growertrace/commands", sid, "POST", {
      action, payload, version: (await state(sid)).version, requestId: randomUUID(),
    });
  }
  const ok = (r: Awaited<ReturnType<typeof call>>, status = 200) => assert.equal(r.status, status, r.text);
  try {
    const hash = await hashPassword(password);
    for (let i = 0; i < 2; i++) {
      const result = await pool.query("INSERT INTO cooperatives(name) VALUES($1) RETURNING id", [`security-${fixture}-${i}`]);
      tenants.push(result.rows[0].id);
    }
    // A admin, B admin, A granular worker, A second admin.
    for (let i = 0; i < 4; i++) {
      const id = randomUUID();
      users.push(id);
      await pool.query("INSERT INTO users(id) VALUES($1)", [id]);
      await pool.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)", [id, `${i}-${fixture}@example.test`, hash]);
      await pool.query("INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions) VALUES($1,$2,$3,$4,$5)",
        [id, tenants[i === 1 ? 1 : 0], `security user ${i}`, i === 2 ? "receiver" : "admin",
          JSON.stringify(i === 2 ? ["read", "farmers.create", "deliveries.create"] : allPermissions)]);
    }
    const a = await login(0), b = await login(1);
    ok(await command(a, "addGrower", { name: `A-${fixture}`, village: "A" }));
    ok(await command(b, "addGrower", { name: `B-${fixture}`, village: "B" }));
    const growerA = (await state(a)).growers[0]!.id;
    const growerB = (await state(b)).growers[0]!.id;
    const delivery = { growerId: growerA, crop: "رمان", weight: 100, date: "2026-10-20" };
    ok(await command(a, "addDelivery", delivery));
    const deliveryA = (await state(a)).deliveries[0]!.id;

    await t.test("two tenants cannot read, mutate or export one another's records", async () => {
      for (const [sid, own, foreign] of [[a, growerA, growerB], [b, growerB, growerA]]) {
        const s = await state(sid!);
        assert.deepEqual(s.growers.map(g => g.id), [own]);
        assert.ok(!JSON.stringify(s).includes(sid === a ? `B-${fixture}` : `A-${fixture}`));
        ok(await command(sid!, "editGrower", { growerId: foreign, name: "intrusion" }), 404);
        ok(await command(sid!, "addDelivery", { ...delivery, growerId: foreign }), 404);
        ok(await call(`/growertrace/exports/statement/${foreign}`, sid), 404);
        ok(await call(`/growertrace/exports/statement/${own}`, sid));
      }
      ok(await command(b, "editDelivery", { ...delivery, deliveryId: deliveryA, growerId: growerB }), 404);
      ok(await call(`/admin/employees/${users[1]}`, a, "PATCH", { active: false }), 404);
      ok(await call(`/admin/employees/${users[1]}/reset`, a, "POST", {}), 404);
      const employees = await call("/admin/employees", a);
      assert.ok(!employees.text.includes(users[1]!));
      const audit = await call("/admin/audit", a);
      assert.ok(audit.data.events.every((e: { cooperativeId: number }) => e.cooperativeId === tenants[0]));
    });

    await t.test("forged actor and tenant fields never override authenticated identity", async () => {
      const request = { action: "addGrower", requestId: randomUUID(), version: (await state(a)).version,
        cooperativeId: tenants[1], actorId: users[1], user: { id: users[1], role: "admin" },
        payload: { name: `forged-${fixture}`, cooperativeId: tenants[1], actor: users[1], createdBy: users[1] } };
      const r = await call("/growertrace/commands", a, "POST", request);
      assert.ok([200, 400].includes(r.status), r.text);
      assert.ok(!(await state(b)).growers.some(g => g.name === `forged-${fixture}`));
      if (r.status === 200) {
        const event = (await call("/admin/audit", a)).data.events.find((e: { action: string }) => e.action === "addGrower");
        assert.ok(event);
        assert.equal(event.actorId, users[0]);
        assert.equal(event.cooperativeId, tenants[0]);
      }
      ok(await call("/admin/cooperative", a, "PATCH", { name: "forged", profile: {}, cooperativeId: tenants[1] }), 400);
      ok(await call(`/admin/employees/${users[2]}`, a, "PATCH", { role: "admin", cooperativeId: tenants[1] }), 400);
    });

    await t.test("entry and edit permissions are independent and cannot impersonate admin", async () => {
      let worker = await login(2);
      ok(await command(worker, "addGrower", { name: `worker-${fixture}` }));
      ok(await command(worker, "addDelivery", delivery));
      ok(await command(worker, "editGrower", { growerId: growerA, name: "denied" }), 403);
      ok(await command(worker, "editDelivery", { ...delivery, deliveryId: deliveryA }), 403);
      ok(await command(worker, "addPrice", { actorId: users[0], role: "admin", cooperativeId: tenants[0] }), 403);
      ok(await call("/admin/employees", worker), 403);
      ok(await call(`/growertrace/exports/statement/${growerA}`, worker), 403);
      ok(await call(`/admin/employees/${users[2]}`, a, "PATCH", { permissions: ["read", "farmers.edit", "deliveries.edit"] }));
      ok(await call("/growertrace/state", worker), 401);
      worker = await login(2);
      ok(await command(worker, "editGrower", { growerId: growerA, name: `edited-${fixture}` }));
      ok(await command(worker, "editDelivery", { ...delivery, deliveryId: deliveryA, weight: 99 }));
      ok(await command(worker, "addGrower", { name: "denied" }), 403);
      ok(await command(worker, "addDelivery", delivery), 403);
      ok(await call(`/admin/employees/${users[2]}`, a, "PATCH", { permissions: ["farmers.create"] }));
      worker = await login(2);
      ok(await call("/growertrace/state", worker), 403);
      ok(await call("/growertrace/commands", worker, "POST", { action: "addGrower", payload: { name: "denied" }, version: 0, requestId: randomUUID() }), 403);
    });

    await t.test("concurrent replay is idempotent; competing versions cannot both commit", async () => {
      const cmd = { action: "addGrower", payload: { name: `once-${fixture}` }, version: (await state(a)).version, requestId: randomUUID() };
      const results = await Promise.all([call("/growertrace/commands", a, "POST", cmd), call("/growertrace/commands", a, "POST", cmd)]);
      results.forEach(r => ok(r));
      assert.equal((await state(a)).growers.filter(g => g.name === cmd.payload.name).length, 1);
      const version = (await state(a)).version;
      const races = await Promise.all([0, 1].map(i => call("/growertrace/commands", a, "POST", {
        ...cmd, version, requestId: randomUUID(), payload: { name: `race-${i}-${fixture}` },
      })));
      assert.deepEqual(races.map(r => r.status).sort(), [200, 409]);
      assert.equal((await state(a)).growers.filter(g => g.name.startsWith("race-")).length, 1);
    });

    await t.test("disabled sessions, reset expiry and concurrent token replay", async () => {
      let worker = await login(2);
      ok(await call(`/admin/employees/${users[2]}`, a, "PATCH", { active: false }));
      ok(await call("/growertrace/state", worker), 401);
      ok(await call("/growertrace/commands", worker, "POST", {}), 401);
      ok(await call(`/growertrace/exports/statement/${growerA}`, worker), 401);
      ok(await call("/auth/login", undefined, "POST", { email: `2-${fixture}@example.test`, password }), 401);
      ok(await call(`/admin/employees/${users[2]}`, a, "PATCH", { active: true, permissions: ["read"] }));
      worker = await login(2);
      const reset = async () => {
        const r = await call(`/admin/employees/${users[2]}/reset`, a, "POST", {});
        ok(r);
        return new URLSearchParams(new URL(r.data.activationUrl).hash.slice(1)).get("token")!;
      };
      const expired = await reset();
      ok(await call("/growertrace/state", worker), 401);
      await pool.query("UPDATE account_tokens SET expires_at=now()-interval '1 second' WHERE user_id=$1 AND token_hash=$2", [users[2], hashToken(expired)]);
      ok(await call("/auth/password", undefined, "POST", { token: expired, password }), 400);
      const token = await reset();
      const replay = await Promise.all([0, 1].map(() => call("/auth/password", undefined, "POST", { token, password })));
      assert.deepEqual(replay.map(r => r.status).sort(), [200, 400]);
      ok(await call("/auth/password", undefined, "POST", { token, password }), 400);
      await login(2);
    });

    await t.test("an invited but unactivated administrator cannot replace the last sign-in-capable administrator", async () => {
      ok(await call(`/admin/employees/${users[3]}`,a,"PATCH",{active:false}));
      const invite = await call("/admin/employees",a,"POST",{
        email:`invited-admin-${fixture}@example.test`,name:"Unactivated administrator",role:"admin",
      });
      ok(invite,201);
      users.push(invite.data.userId);
      const target = await pool.query("SELECT password_hash FROM credentials WHERE user_id=$1",[invite.data.userId]);
      assert.equal(target.rows[0].password_hash,null);
      ok(await call(`/admin/employees/${users[0]}`,a,"PATCH",{active:false}),409);
      ok(await call(`/admin/employees/${users[0]}`,a,"PATCH",{role:"receiver"}),409);
      ok(await call("/admin/employees",a));
      const remaining = await pool.query("SELECT role,active FROM cooperative_memberships WHERE user_id=$1",[users[0]]);
      assert.deepEqual(remaining.rows[0],{role:"admin",active:true});
      // Restore the concurrent-admin fixture and leave the unactivated invite inactive.
      ok(await call(`/admin/employees/${users[3]}`,a,"PATCH",{active:true}));
      ok(await call(`/admin/employees/${invite.data.userId}`,a,"PATCH",{active:false}));
    });

    await t.test("employee form presets match server defaults and preserve approval separation on create and edit", async () => {
      // Import the actual pure module used by both Arabic employee forms,
      // not a duplicate test fixture that could drift from the UI.
      const {rolePreset, employeePermissionInput} = await import(new URL("../../../growers-coop/src/lib/account-permissions.ts", import.meta.url).href);
      for (const role of Object.keys(rolePermissions)) {
        assert.deepEqual(rolePreset[role], rolePermissions[role], `UI preset drift: ${role}`);
      }
      const created = await call("/admin/employees", a, "POST", {
        email:`preset-${fixture}@example.test`, name:"Preset regression",
        ...employeePermissionInput("accountant",rolePreset.accountant),
      });
      ok(created,201);
      users.push(created.data.userId);
      const token = new URLSearchParams(new URL(created.data.activationUrl).hash.slice(1)).get("token");
      ok(await call("/auth/password",undefined,"POST",{token,password}));
      const signIn = async () => {
        const r = await call("/auth/login",undefined,"POST",{email:`preset-${fixture}@example.test`,password});
        ok(r); return /sid=([^;]+)/.exec(r.cookie)![1]!;
      };
      let sid = await signIn();
      ok(await command(sid,"approveDelivery",{deliveryId:deliveryA,priceId:"missing"}),403);
      ok(await call(`/admin/employees/${created.data.userId}`,a,"PATCH",
        employeePermissionInput("evaluator",rolePreset.evaluator)));
      sid = await signIn();
      ok(await command(a,"addDelivery",delivery));
      const d = (await state(a)).deliveries.at(-1)!;
      ok(await command(sid,"evaluate",{deliveryId:d.id,grade:"Preset",acceptedWeight:90}));
      ok(await command(a,"addPrice",{crop:"رمان",grade:"Preset",unitPrice:1,currency:"ILS",effectiveFrom:"2026-10-01"}));
      const price = (await state(a)).prices.at(-1)!;
      ok(await command(sid,"approveDelivery",{deliveryId:d.id,priceId:price.id}));
      assert.equal((await state(a)).deliveries.find(x => x.id === d.id)!.status,"approved");
      ok(await call(`/admin/employees/${created.data.userId}`,a,"PATCH",
        employeePermissionInput("accountant",rolePreset.accountant)));
      sid = await signIn();
      ok(await command(sid,"approveDelivery",{deliveryId:d.id,priceId:price.id}),403);
    });

    await t.test("simultaneous administrator demotions preserve a final administrator", async () => {
      const second = await login(3);
      const races = await Promise.all([
        call(`/admin/employees/${users[0]}`, a, "PATCH", { role: "receiver" }),
        call(`/admin/employees/${users[3]}`, second, "PATCH", { role: "receiver" }),
      ]);
      assert.deepEqual(races.map(r => r.status).sort(), [200, 409]);
      const remaining = await pool.query("SELECT user_id FROM cooperative_memberships WHERE cooperative_id=$1 AND role='admin' AND active", [tenants[0]]);
      assert.equal(remaining.rowCount, 1);
      const sid = remaining.rows[0].user_id === users[0] ? a : second;
      ok(await call(`/admin/employees/${remaining.rows[0].user_id}`, sid, "PATCH", { active: false }), 409);
      ok(await call(`/admin/employees/${remaining.rows[0].user_id}`, sid, "PATCH", { role: "receiver" }), 409);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    try {
      await transaction(async c => {
        // Every deletion is scoped to fixture-generated tenant/user IDs.
        for (const table of ["shipment_deliveries", "shipments", "payments", "deliveries", "buyer_crm", "growers", "structured_audit"]) {
          await c.query(`DELETE FROM ${table} WHERE cooperative_id=ANY($1::int[])`, [tenants]);
        }
        await c.query("DELETE FROM trace_ledgers WHERE id=ANY($1::int[])", [tenants]);
        await c.query("DELETE FROM sessions WHERE sess->>'userId'=ANY($1::text[])", [users]);
        await c.query("DELETE FROM account_tokens WHERE user_id=ANY($1::text[])", [users]);
        await c.query("DELETE FROM credentials WHERE user_id=ANY($1::text[])", [users]);
        await c.query("DELETE FROM cooperative_memberships WHERE cooperative_id=ANY($1::int[])", [tenants]);
        await c.query("DELETE FROM users WHERE id=ANY($1::text[])", [users]);
        await c.query("DELETE FROM cooperatives WHERE id=ANY($1::int[])", [tenants]);
      });
    } finally {
      if (originalOrigin === undefined) delete process.env.APP_ORIGIN;
      else process.env.APP_ORIGIN = originalOrigin;
      await pool.end();
    }
  }
});

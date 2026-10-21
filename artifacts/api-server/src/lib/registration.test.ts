import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { pool } from "@workspace/db";
import app from "../app";
import { hashPassword, transaction } from "./auth";
import { allPermissions } from "./permissions";
import { LoginWithPasswordResponse, ListEmployeesResponse, GetCurrentAuthUserResponse } from "@workspace/api-zod";

test("screen registration creates only pending accounts; preserves identities and requires administrator approval", async () => {
  const tag = randomUUID();
  const email = `register-${tag}@example.test`;
  const adminId = randomUUID(), legacyId = randomUUID();
  const ids = [adminId,legacyId];
  const password = "Registration-test-only-123";
  const previousOrigin = process.env.APP_ORIGIN;
  const server = app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve => server.once("listening",resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.APP_ORIGIN = origin;
  const call = async (path: string, body?: unknown, sid?: string, method = body ? "POST" : "GET", requestOrigin = origin) => {
    const r = await fetch(`${origin}/api${path}`,{
      method,headers:{"Content-Type":"application/json",Origin:requestOrigin,...(sid ? {Cookie:sid} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}),
    });
    return {status:r.status,data:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]};
  };
  const registration = {name:"Registration test",email,password};
  try {
    const coop = await pool.query("SELECT 1 FROM cooperatives WHERE id=1");
    assert.equal(coop.rowCount,1,"Run cooperative migration first in the development/test database");
    await transaction(async c => {
      await c.query("INSERT INTO users(id) VALUES($1)",[adminId]);
      await c.query("INSERT INTO users(id,email) VALUES($1,$2)",[legacyId,`legacy-${tag}@example.test`]);
      await c.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)",
        [adminId,`admin-${tag}@example.test`,await hashPassword(password)]);
      await c.query(`INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions)
        VALUES($1,1,'Test administrator','admin',$2)`,[adminId,JSON.stringify(allPermissions)]);
    });
    assert.equal((await call("/auth/register",registration,undefined,"POST","https://foreign.invalid")).status,403);
    assert.equal((await call("/auth/register",{...registration,role:"admin",permissions:["admin"],cooperativeId:2})).status,400);
    const created = await call("/auth/register",registration);
    assert.equal(created.status,202);
    assert.equal(created.cookie,undefined,"Registration must not silently sign in");
    const row = (await pool.query(`SELECT m.*,c.password_hash FROM cooperative_memberships m
      JOIN credentials c ON c.user_id=m.user_id WHERE c.email=$1`,[email])).rows[0];
    ids.push(row.user_id);
    assert.equal(row.role,"pending");
    assert.deepEqual(row.permissions,[]);
    assert.equal(row.cooperative_id,1);
    assert.notEqual(row.password_hash,password);
    const login = await call("/auth/login",{email,password});
    assert.equal(login.status,200);
    assert.equal(LoginWithPasswordResponse.parse(login.data).user.role,"pending");
    for (const path of ["/growertrace/state","/admin/employees","/growertrace/exports/statement/1"]) {
      assert.equal((await call(path,undefined,login.cookie)).status,403);
    }
    const duplicate = await call("/auth/register",{...registration,name:"Replacement",email:email.toUpperCase(),password:"Different-password-123"});
    assert.deepEqual({status:duplicate.status,data:duplicate.data},{status:created.status,data:created.data});
    const unchanged = (await pool.query("SELECT password_hash FROM credentials WHERE email=$1",[email])).rows[0];
    assert.equal(unchanged.password_hash,row.password_hash);
    assert.equal((await call("/auth/register",{...registration,email:`legacy-${tag}@example.test`})).status,202);
    assert.equal((await pool.query("SELECT 1 FROM credentials WHERE user_id=$1",[legacyId])).rowCount,0);
    assert.equal((await call("/auth/register",{...registration,password:"short"})).status,400);
    assert.equal((await call("/auth/register",registration)).status,429);
    const admin = await call("/auth/login",{email:`admin-${tag}@example.test`,password});
    const employees = await call("/admin/employees",undefined,admin.cookie);
    assert.ok(ListEmployeesResponse.parse(employees.data).employees.some(e => e.userId === row.user_id && e.role === "pending"));
    assert.equal((await call(`/admin/employees/${row.user_id}`,{role:"receiver"},admin.cookie,"PATCH")).status,200);
    assert.equal(GetCurrentAuthUserResponse.parse((await call("/auth/user",undefined,login.cookie)).data).user,null,"Approval revokes the old session");
    const approved = await call("/auth/login",{email,password});
    const approvedUser = LoginWithPasswordResponse.parse(approved.data).user;
    assert.equal(approvedUser.role,"receiver");
    assert.ok(approvedUser.permissions.includes("read"));
    assert.ok(!approvedUser.permissions.includes("admin"));
    const events = await pool.query("SELECT after FROM structured_audit WHERE action='account.request' AND entity_id=$1",[row.user_id]);
    assert.equal(events.rowCount,1);
    assert.equal(events.rows[0].after.identityVerified,false);
    assert.ok(!JSON.stringify(events.rows).includes(password));
    assert.ok(!JSON.stringify(events.rows).includes(row.password_hash));
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    // Include a partially created test account even if an assertion failed.
    const extra = await pool.query("SELECT user_id FROM credentials WHERE email=$1",[email]);
    for (const r of extra.rows) if (!ids.includes(r.user_id)) ids.push(r.user_id);
    await transaction(async c => {
      await c.query("DELETE FROM structured_audit WHERE actor_id=ANY($1::text[]) OR entity_id=ANY($1::text[])",[ids]);
      await c.query("DELETE FROM sessions WHERE sess->>'userId'=ANY($1::text[])",[ids]);
      await c.query("DELETE FROM account_tokens WHERE user_id=ANY($1::text[])",[ids]);
      await c.query("DELETE FROM credentials WHERE user_id=ANY($1::text[])",[ids]);
      await c.query("DELETE FROM cooperative_memberships WHERE user_id=ANY($1::text[])",[ids]);
      await c.query("DELETE FROM users WHERE id=ANY($1::text[])",[ids]);
    });
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN=previousOrigin;
    await pool.end();
  }
});

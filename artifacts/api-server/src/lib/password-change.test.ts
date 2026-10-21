import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import { pool } from "@workspace/db";
import authRoutes from "../routes/auth";
import { authMiddleware } from "../middlewares/authMiddleware";
import { hashPassword, hashToken, verifyPassword } from "./auth";

test("password change validates current password, rotates sessions, revokes reset links and stores only bcrypt",async()=>{
  const id = crypto.randomUUID(), email = `test-${id}@example.test`;
  const password = crypto.randomBytes(18).toString("base64url"), nextPassword=crypto.randomBytes(18).toString("base64url");
  const app=express(); app.use(cookieParser(),express.json(),authMiddleware,authRoutes);
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  const origin=`http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;
  const call=async(path:string,body?:unknown,sid?:string,source=origin)=>{
    const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Origin:source,...(body?{"Content-Type":"application/json"}:{}),...(sid?{Cookie:`sid=${sid}`}:{})},body:body?JSON.stringify(body):undefined});
    return {status:res.status,body:await res.json() as {user?:{id:string}|null},sid:res.headers.get("set-cookie")?.match(/sid=([^;]+)/)?.[1]};
  };
  let coop: number|undefined;
  try {
    coop=(await pool.query("SELECT id FROM cooperatives ORDER BY id LIMIT 1")).rows[0].id;
    await pool.query("INSERT INTO users(id,first_name) VALUES($1,'Password test')",[id]);
    await pool.query("INSERT INTO cooperative_memberships(user_id,cooperative_id,name,role,permissions) VALUES($1,$2,'Password test','pending','[]')",[id,coop]);
    await pool.query("INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)",[id,email,await hashPassword(password)]);
    const login=await call("/auth/login",{email,password});
    assert.equal(login.status,200);
    const other=await call("/auth/login",{email,password});
    assert.equal(other.status,200);
    assert.equal((await call("/auth/change-password",{currentPassword:password,newPassword:nextPassword})).status,401);
    assert.equal((await call("/auth/change-password",{currentPassword:"wrong",newPassword:nextPassword},login.sid)).status,400);
    assert.equal((await call("/auth/change-password",{currentPassword:password,newPassword:"short"},login.sid)).status,400);
    assert.equal((await call("/auth/change-password",{currentPassword:password,newPassword:"ع".repeat(37)},login.sid)).status,400);
    assert.equal((await call("/auth/change-password",{currentPassword:password,newPassword:password},login.sid)).status,400);
    assert.equal((await call("/auth/change-password",{currentPassword:password,newPassword:nextPassword},login.sid,"https://wrong.example")).status,403);
    const token=crypto.randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO account_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'reset',now()+interval '1 hour')",[hashToken(token),id]);
    const changed=await call("/auth/change-password",{currentPassword:password,newPassword:nextPassword},login.sid);
    assert.equal(changed.status,200); assert.ok(changed.sid); assert.notEqual(changed.sid,login.sid);
    assert.equal((await call("/auth/user",undefined,login.sid)).body.user,null);
    assert.equal((await call("/auth/user",undefined,other.sid)).body.user,null);
    assert.equal((await call("/auth/user",undefined,changed.sid)).body.user?.id,id);
    assert.equal((await call("/auth/login",{email,password})).status,401);
    assert.equal((await call("/auth/login",{email,password:nextPassword})).status,200);
    const stored=(await pool.query("SELECT password_hash FROM credentials WHERE user_id=$1",[id])).rows[0].password_hash;
    assert.match(stored,/^\$2[aby]\$12\$/);
    assert.equal(await verifyPassword(nextPassword,stored),true);
    assert.equal((await pool.query("SELECT consumed_at IS NOT NULL used FROM account_tokens WHERE user_id=$1",[id])).rows[0].used,true);
    const audit=(await pool.query("SELECT before,after FROM structured_audit WHERE actor_id=$1 AND action='password.change'",[id])).rows;
    assert.equal(audit.length,1); assert.deepEqual(audit[0],{before:null,after:null});
  } finally {
    await pool.query("DELETE FROM sessions WHERE sess->>'userId'=$1",[id]);
    await pool.query("DELETE FROM account_tokens WHERE user_id=$1",[id]);
    await pool.query("DELETE FROM structured_audit WHERE actor_id=$1",[id]);
    await pool.query("DELETE FROM credentials WHERE user_id=$1",[id]);
    await pool.query("DELETE FROM cooperative_memberships WHERE user_id=$1",[id]);
    await pool.query("DELETE FROM users WHERE id=$1",[id]);
    server.close(); await pool.end();
  }
});

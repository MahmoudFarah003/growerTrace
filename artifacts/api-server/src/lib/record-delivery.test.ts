import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import type { Staff, TraceCommand } from "@workspace/api-zod";
import { applyCommand, initialLedger } from "./trace-domain";
import { readRelationalState, persistRelationalState, lockBusinessTables, ledgerMetadata } from "./trace-storage";
import { audit } from "./auth";

test("record and correct a delivery with human grade, receipt metadata, audit, and rollback", async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await lockBusinessTables(c);
    const tenant = (await c.query("SELECT cooperative_id FROM growers LIMIT 1")).rows[0].cooperative_id;
    const original = (await c.query("SELECT count(*)::integer n FROM deliveries")).rows[0].n;
    let s = await readRelationalState(c, ledgerMetadata(initialLedger()), tenant);
    const seed = s.deliveries.find(d => d.legacyGrade && d.legacyGrader)!;
    assert.ok(seed, "Existing grade and grader fixture required");
    const user: Staff = { id: "rollback-test", name: "Receipt test", role: "receiver", cooperativeId: tenant, permissions: ["read", "deliveries.create", "deliveries.edit"] };
    const now = new Date().toISOString();
    const input = { growerId: seed.growerId, weight: 123.45, date: now.slice(0,10), recordedGrade: seed.legacyGrade!, graderName: seed.legacyGrader!, receivedAt: now, notes: "ملاحظات الاستلام", intakeReference: randomUUID() };
    const run = async (action: TraceCommand["action"], payload: Record<string, unknown>, requestId = randomUUID()) => {
      const before = structuredClone(s);
      applyCommand(s,user,{action,payload,version:s.version,requestId},now);
      await persistRelationalState(c,before,s,tenant);
      for (const e of s.audit.slice(before.audit.length)) {
        await audit(c,{id:user.id,name:user.name,cooperativeId:tenant},e.action,"business",e.entityId,e.before ?? null,e.after ?? null);
      }
      s = await readRelationalState(c,ledgerMetadata(s),tenant);
    };
    const invalid = (payload: Record<string, unknown>) => assert.throws(() => applyCommand(structuredClone(s), user, {action:"addDelivery",payload,version:s.version,requestId:randomUUID()}, now));
    invalid({...input,weight:0}); invalid({...input,weight:-1}); invalid({...input,weight:1.234});
    invalid({...input,growerId:"nonexistent"}); invalid({...input,recordedGrade:"invented"});
    invalid({...input,graderName:"invented"}); invalid({...input,receivedAt:undefined});
    invalid({...input,receivedAt:"2099-01-01T00:00:00Z"});
    const request = randomUUID();
    await run("addDelivery",input,request);
    const d = s.deliveries.find(d => d.createdBy === user.name)!;
    assert.ok(d.id && d.number);
    assert.equal(d.recordedGrade,input.recordedGrade);
    assert.equal(d.graderName,input.graderName);
    assert.equal(d.receivedAt,now);
    assert.equal(d.intakeReference,input.intakeReference);
    invalid(input);
    assert.equal(d.evaluations.length,0, "Do not manufacture accepted weight or reassess quality");
    assert.equal(d.status,"received");
    const raw = (await c.query("SELECT grade,grader_name,notes,gross_weight_kg FROM deliveries WHERE delivery_id=$1",[d.id])).rows[0];
    assert.equal(raw.grade,input.recordedGrade);
    assert.equal(raw.grader_name,input.graderName);
    assert.equal(raw.notes,input.notes);
    assert.equal(Number(raw.gross_weight_kg),123.45);
    await run("addDelivery",input,request);
    assert.equal((await c.query("SELECT count(*)::integer n FROM deliveries")).rows[0].n,original + 1, "Retry must not duplicate");
    assert.throws(() => applyCommand(structuredClone(s),user,{action:"editDelivery",payload:{...input,deliveryId:d.id},version:s.version,requestId:randomUUID()},now));
    await run("editDelivery",{...input,deliveryId:d.id,weight:125,notes:"تصحيح",reason:"قراءة الوزن"});
    const edited = s.deliveries.find(row => row.id === d.id)!;
    assert.equal(edited.weight,125);
    assert.equal(edited.number,d.number);
    assert.equal(edited.createdBy,user.name);
    const log = (await c.query("SELECT actor_id,actor_name,before,after,created_at FROM structured_audit WHERE cooperative_id=$1 AND entity_id=$2 AND action=$3 ORDER BY id DESC LIMIT 1",[tenant,d.id,"editDelivery"])).rows[0];
    assert.equal(log.actor_id,user.id);
    assert.equal(log.actor_name,user.name);
    assert.equal(log.before.weight,123.45);
    assert.equal(log.after.weight,125);
    assert.equal(log.after.reason,"قراءة الوزن");
    assert.ok(log.created_at);
    const assessed = structuredClone(s);
    assessed.deliveries.find(row=> row.id===d.id)!.status = "evaluated";
    assert.throws(()=>applyCommand(assessed,user,{action:"editDelivery",payload:{...input,deliveryId:d.id,reason:"x"},version:assessed.version,requestId:randomUUID()},now));
    await c.query("ROLLBACK");
    assert.equal((await c.query("SELECT count(*)::integer n FROM deliveries")).rows[0].n,original);
  } finally {
    await c.query("ROLLBACK");
    c.release();
    await pool.end();
  }
});

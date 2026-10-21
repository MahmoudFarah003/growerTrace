import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import type { Staff, TraceCommand } from "@workspace/api-zod";
import { GetOfficialPaymentsReportResponse, GetTraceStateResponse } from "@workspace/api-zod";
import { applyCommand, DomainError, initialLedger, type Ledger } from "./trace-domain";
import { ledgerMetadata, persistRelationalState, readRelationalState } from "./trace-storage";
import { readOfficialPayments } from "./official-payments";
import { publicState } from "../routes/growertrace";
import { withoutLegacyMoney } from "./official-money-policy";

const now = "2026-10-21T10:00:00Z";
const user: Staff = { id:"receiver", name:"Receiver", role:"receiver", cooperativeId:42,
  permissions:["read","deliveries.create","deliveries.edit"] };
const intake = { growerId:"1", weight:100, date:"2026-10-20" };
const command = (s: Ledger, action: TraceCommand["action"], payload: Record<string,unknown>): TraceCommand =>
  ({action,payload,version:s.version,requestId:randomUUID()});
function fixture() {
  const s = initialLedger();
  s.growers.push({id:"1",name:"Grower",village:"",phone:""});
  return s;
}
function historical() {
  const s = fixture();
  s.deliveries.push({id:"2",number:"LEGACY-D-2",...intake,crop:"",createdBy:"",createdAt:"",
    status:"received",evaluations:[],legacy:true,legacyGrade:"A",legacyGrader:"Grader",
    legacyNotes:"Source notes",legible:false,amount:1000,unitPrice:10,currency:"ILS"});
  s.payments.push({id:"3",growerId:"1",amount:1234.56,currency:"ILS",date:"",method:"",reference:"",
    actor:"",at:"",legacy:true,recordedAmount:1234.56,calculatedShareKg:90});
  return s;
}
const set = (s: Ledger, value: unknown, expectedValue: unknown = null, actor = user) =>
  applyCommand(s,actor,command(s,"setDeliveryValue",{deliveryId:"2",deliveryValueIls:value,expectedValue,reason:"Manual correction"}),now);
const status = (expected: number) => (error: unknown) => error instanceof DomainError && error.status === expected;

test("manual intake values accept absent/null/zero/max; reject blanks, invalid types, nonfinite, negative and excess precision", () => {
  for (const value of [undefined,null,0,0.01,12.34,9999999999.98,9999999999.99]) {
    const s = fixture();
    applyCommand(s,user,command(s,"addDelivery",{...intake,...(value === undefined ? {} : {deliveryValueIls:value})}),now);
    assert.equal(s.deliveries[0].deliveryValueIls,value ?? null);
    assert.equal(s.audit[0].before!.deliveryValueIls,null);
    assert.equal(s.audit[0].after!.deliveryValueIls,value ?? null);
    GetTraceStateResponse.parse({...s,currentUser:user});
  }
  for (const value of [""," ","0","12.34",false,true,{},[],NaN,Infinity,-Infinity,-0.01,1.001,0.00001,10000000000]) {
    const s = fixture();
    const before = structuredClone(s);
    assert.throws(() => applyCommand(s,user,command(s,"addDelivery",{...intake,deliveryValueIls:value}),now),status(400));
    assert.deepEqual(s,before);
    assert.throws(() => set(historical(),value),status(400));
  }
});

test("intake corrections audit null/zero and preserve omitted manual values and existing edit boundaries", () => {
  const s = fixture();
  applyCommand(s,user,command(s,"addDelivery",{...intake,deliveryValueIls:0}),now);
  const deliveryId = s.deliveries[0].id;
  const edit = (fields: Record<string,unknown>) => applyCommand(s,user,command(s,"editDelivery",{...intake,deliveryId,...fields}),now);
  edit({deliveryValueIls:1.25});
  assert.equal(s.audit.at(-1)!.before!.deliveryValueIls,0);
  assert.equal(s.audit.at(-1)!.after!.deliveryValueIls,1.25);
  edit({weight:99});
  assert.equal(s.deliveries[0].deliveryValueIls,1.25);
  assert.equal(s.audit.at(-1)!.after!.deliveryValueIls,1.25);
  edit({deliveryValueIls:null});
  assert.equal(s.audit.at(-1)!.before!.deliveryValueIls,1.25);
  assert.equal(s.audit.at(-1)!.after!.deliveryValueIls,null);
  s.deliveries[0].status = "evaluated";
  assert.throws(() => edit({deliveryValueIls:5}),status(400));
  const old = historical();
  assert.throws(() => applyCommand(old,user,command(old,"editDelivery",{...intake,deliveryId:"2",deliveryValueIls:5}),now),status(400));
});

test("standalone value command permits finance or delivery editor on historical/assessed rows; audits, conflicts and replay", () => {
  for (const legacy of [true,false]) {
    const s = historical();
    Object.assign(s.deliveries[0],{legacy,status:"approved",approvedAt:now});
    const source = structuredClone(s.deliveries[0]);
    const payments = structuredClone(s.payments);
    const cmd = command(s,"setDeliveryValue",{deliveryId:"2",deliveryValueIls:0,expectedValue:null,reason:"  Source correction  "});
    applyCommand(s,user,cmd,now);
    assert.deepEqual({...s.deliveries[0],deliveryValueIls:undefined},{...source,deliveryValueIls:undefined});
    assert.deepEqual(s.payments,payments);
    const event = s.audit.at(-1)!;
    assert.deepEqual(event.before,{deliveryValueIls:null});
    assert.deepEqual(event.after,{deliveryValueIls:0,reason:"Source correction"});
    assert.equal(event.actorId,user.id);
    assert.equal(event.cooperativeId,42);
    assert.equal(event.at,now);
    assert.deepEqual(withoutLegacyMoney(event),event);
    const saved = structuredClone(s);
    applyCommand(s,user,cmd,now);
    assert.deepEqual(s,saved,"Same request must not add another audit or bump version");
    assert.throws(() => set(s,10,null),status(409));
    assert.deepEqual(s,saved);
    assert.throws(() => applyCommand(s,user,{...cmd,requestId:randomUUID(),payload:{...cmd.payload,expectedValue:0}},now),status(409));
    set(s,9999999999.99,0,{...user,role:"accountant",permissions:["read","finance"]});
    set(s,null,9999999999.99);
    assert.equal(s.deliveries[0].deliveryValueIls,null);
  }
  for (const permissions of [[],["read"],["read","evaluation"],["read","shipping"],["finance"],["deliveries.edit"]]) {
    const s = historical(), before = structuredClone(s);
    assert.throws(() => set(s,5,null,{...user,permissions}),status(403));
    assert.deepEqual(s,before);
  }
  for (const fields of [{reason:""},{reason:"  "},{reason:null},{expectedValue:undefined},{deliveryValueIls:undefined},
    {notes:"forged"},{weight:1},{recordedGrade:"B"},{growerId:"99"},{actorId:"forged"},{expectedValue:"0"}]) {
    const s = historical();
    assert.throws(() => applyCommand(s,user,command(s,"setDeliveryValue",
      {deliveryId:"2",deliveryValueIls:5,expectedValue:null,reason:"Correction",...fields}),now),status(400));
  }
  assert.throws(() => applyCommand(historical(),user,command(historical(),"setDeliveryValue",
    {deliveryId:"foreign-tenant-id",deliveryValueIls:5,expectedValue:null,reason:"Correction"}),now),status(404));
});

test("public receiver and finance views expose approved manual value but never legacy tariff money", () => {
  const s = historical(); set(s,12.34);
  for (const actor of [user,{...user,permissions:["read","finance"]},{...user,permissions:["read","admin"]}]) {
    const view = publicState(s,actor);
    assert.equal(view.deliveries[0].deliveryValueIls,12.34);
    assert.equal(view.deliveries[0].amount,undefined);
    assert.equal(view.deliveries[0].unitPrice,undefined);
    assert.equal(view.payments.length,0);
    assert.equal(view.prices.length,0);
  }
  for (const action of ["addPayment","approveDelivery","addPrice"] as const)
    assert.throws(() => applyCommand(s,{...user,role:"admin",permissions:undefined},command(s,action,{}),now),status(410));
});

type Query = { sql: string; values: unknown[] };
function client(handler: (sql: string, values: unknown[]) => object[]) {
  const queries: Query[] = [];
  const c = { query: async (sql: string, values: unknown[] = []) => {
    queries.push({sql,values});
    return {rows:handler(sql,values)};
  }} as unknown as PoolClient;
  return {c,queries};
}

test("relational projection uses authoritative nullable column and tenant predicates, ignoring workflow money", async () => {
  for (const value of [null,"0.00","12.34"]) {
    const {c,queries} = client(sql => sql.includes("FROM deliveries") ? [{
      delivery_id:2,grower_id:1,delivery_date:"2026-10-20",gross_weight_kg:"100.00",delivery_value_ils:value,
      workflow:{deliveryValueIls:999,crop:"Pomegranate"},grade:"A",
    }] : []);
    const s = await readRelationalState(c,{},42);
    assert.equal(s.deliveries[0].deliveryValueIls,value === null ? null : Number(value));
    for (const q of queries) { assert.match(q.sql,/cooperative_id=\$1/); assert.deepEqual(q.values,[42]); }
    assert.ok(queries.find(q=>q.sql.includes("FROM deliveries"))!.sql.includes("delivery_value_ils"));
  }
});

test("persistence changes only manual column on old/assessed rows, scoped by tenant; payments and workflow untouched", async () => {
  for (const legacy of [true,false]) {
    const s = historical(); Object.assign(s.deliveries[0],{legacy,status:"approved"});
    const before = structuredClone(s);
    set(s,0);
    const {c,queries} = client(() => []);
    await persistRelationalState(c,before,s,42);
    assert.deepEqual(queries,[{sql:"UPDATE deliveries SET delivery_value_ils=$2 WHERE delivery_id=$1 AND cooperative_id=$3",values:["2",0,42]}]);
    assert.deepEqual(s.payments,before.payments);
    const malicious = structuredClone(s); malicious.deliveries[0].weight = 1;
    if (legacy) await assert.rejects(persistRelationalState(c,s,malicious,42),/تاريخي/);
  }
  const s = fixture(), before = structuredClone(s);
  applyCommand(s,user,command(s,"addDelivery",{...intake,deliveryValueIls:12.34}),now);
  const {c,queries} = client(sql => sql.startsWith("SELECT COALESCE") ? [{last_id:2}] : []);
  await persistRelationalState(c,before,s,42);
  const insert = queries.find(q=>q.sql.startsWith("INSERT INTO deliveries"))!;
  assert.match(insert.sql,/delivery_value_ils/);
  assert.equal(insert.values[9],12.34);
  assert.equal(insert.values[5],42);
  assert.equal(JSON.parse(insert.values[4] as string).deliveryValueIls,undefined);
  const edited = structuredClone(s);
  applyCommand(edited,user,command(edited,"editDelivery",{...intake,deliveryId:s.deliveries[0].id,weight:99,deliveryValueIls:0}),now);
  const correction = client(() => []);
  await persistRelationalState(correction.c,s,edited,42);
  assert.equal(correction.queries.length,1);
  assert.match(correction.queries[0].sql,/delivery_value_ils=\$10.*cooperative_id=\$8/);
  assert.equal(correction.queries[0].values[9],0);
  assert.equal(correction.queries[0].values[7],42);
  assert.equal(JSON.parse(correction.queries[0].values[1] as string).deliveryValueIls,undefined);
  assert.ok(!("deliveries" in ledgerMetadata(edited)));
});

test("official report returns real manual column per delivery without summing or changing official seasonal amounts", async () => {
  const {c,queries} = client(sql => {
    if (sql.includes("SELECT DISTINCT season")) return [{season:"2026"}];
    if (sql.includes("FROM growers")) return [{grower_id:1,grower_name:"Grower",village:null},{grower_id:2,grower_name:"Unrecorded",village:null}];
    if (sql.includes("FROM payments")) return [{payment_id:731,grower_id:1,calculated_share_kg:"90.00",amount_ils:"1234.56",paid_date:null,dispute_flag:false,dispute_notes:null}];
    if (sql.includes("SELECT d.delivery_id")) return [null,"0.00","9999999999.99"].map((value,i) => ({
      delivery_id:i+1,grower_id:1,delivery_date:"2026-10-20",gross_weight_kg:"100.00",delivery_value_ils:value,
      grade:"A",grader_name:"Grader",notes:null,legible:true,unshipped:true,
    }));
    if (sql.includes("min(delivery_date)")) return [{start:"2026-10-20",finish:"2026-10-20"}];
    if (sql.includes("FROM shipments")) return [];
    throw new Error(`Unexpected query: ${sql}`);
  });
  const report = GetOfficialPaymentsReportResponse.parse(await readOfficialPayments(c,42));
  assert.equal(report.growers[0].paymentId,731,"Use real payment_id, not grower_id");
  assert.equal(report.growers[1].paymentId,null,"No synthetic payment ID for unrecorded grower");
  assert.deepEqual(report.growers[0].deliveries.map(d=>d.deliveryValueIls),[null,0,9999999999.99]);
  assert.equal(report.growers[0].amountIls,1234.56);
  assert.equal(report.growers[0].shareKg,90);
  assert.equal(report.growers[0].grossWeightKg,300);
  for (const q of queries) {
    assert.ok(q.sql.startsWith("SELECT"),"Report must be read only");
    assert.equal(q.values[0],42);
    assert.match(q.sql,/cooperative_id=\$1/);
  }
});

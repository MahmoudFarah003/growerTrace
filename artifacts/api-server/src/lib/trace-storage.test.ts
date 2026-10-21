import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { GetTraceStateResponse, type Staff, type TraceCommand } from "@workspace/api-zod";
import { applyCommand, balance, remainingWeight } from "./trace-domain";
import { ledgerMetadata, lockBusinessTables, persistRelationalState, readRelationalState } from "./trace-storage";
import { traceCsv } from "./trace-export";

test("relational historical reads and full command lifecycle persist atomically, then roll back", async () => {
  const client = await pool.connect();
  // Full ordered snapshots ensure this test leaves every original source field
  // and every extension untouched. All test records are inside one rollback.
  const snapshot = async () => {
    const rows = await client.query(`
      SELECT jsonb_build_object(
        'growers',(SELECT jsonb_agg(to_jsonb(t) ORDER BY grower_id) FROM growers t),
        'deliveries',(SELECT jsonb_agg(to_jsonb(t) ORDER BY delivery_id) FROM deliveries t),
        'payments',(SELECT jsonb_agg(to_jsonb(t) ORDER BY payment_id) FROM payments t),
        'buyers',(SELECT jsonb_agg(to_jsonb(t) ORDER BY buyer_id) FROM buyer_crm t),
        'shipments',(SELECT jsonb_agg(to_jsonb(t) ORDER BY shipment_id) FROM shipments t),
        'links',(SELECT jsonb_agg(to_jsonb(t) ORDER BY shipment_id,delivery_id) FROM shipment_deliveries t),
        'ledger',(SELECT data FROM trace_ledgers WHERE id=1)) AS data`);
    return rows.rows[0].data;
  };
  let original: unknown;
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM trace_ledgers WHERE id=1 FOR UPDATE");
    await lockBusinessTables(client);
    original = await snapshot();
    const raw = await client.query("SELECT data FROM trace_ledgers WHERE id=1");
    let s = await readRelationalState(client,raw.rows[0].data);
    const admin: Staff = {id:"rollback-test",name:"Integration test",role:"admin"};
    assert.equal(s.growers.length,18);
    assert.equal(s.deliveries.filter(d => d.legacy).length,64);
    assert.equal(s.payments.filter(p => p.legacy).length,18);
    assert.equal(s.shipments.filter(sh => sh.legacy).length,5);
    assert.equal(s.buyers.length,5);
    assert.equal(s.shipments.flatMap(sh => sh.lines).length,36);
    assert.ok(s.shipments.every(sh => sh.buyerId && s.buyers.some(b => b.id === sh.buyerId && b.name === sh.buyer)));
    assert.ok(s.deliveries.every(d => !d.legacy || (!d.evaluations.length && !d.crop && !d.createdAt && !d.approvedAt)));
    assert.ok(s.payments.every(p => !p.legacy || p.paidConfirmed === false));
    assert.ok(s.shipments.flatMap(sh => sh.lines).every(l => l.allocationUnknown));
    GetTraceStateResponse.parse({...s,currentUser:admin});
    const legacyDelivery = s.deliveries.find(d => d.legacy)!;
    const legacyShipment = s.shipments.find(sh => sh.legacy)!;
    const command = (action: TraceCommand["action"], payload: Record<string,unknown>): TraceCommand =>
      ({action,payload,version:s.version,requestId:randomUUID()});
    const run = async (action: TraceCommand["action"], payload: Record<string,unknown>) => {
      const cmd = command(action,payload);
      const before = structuredClone(s);
      applyCommand(s,admin,cmd,"2026-10-21T10:00:00Z");
      await persistRelationalState(client,before,s);
      await client.query("UPDATE trace_ledgers SET data=$1::jsonb WHERE id=1",[JSON.stringify(ledgerMetadata(s))]);
      s = await readRelationalState(client,ledgerMetadata(s));
      GetTraceStateResponse.parse({...s,currentUser:admin});
      return cmd;
    };
    assert.throws(() => applyCommand(s,admin,command("evaluate",{deliveryId:legacyDelivery.id,grade:"A",acceptedWeight:1,reason:"review"})));
    assert.throws(() => applyCommand(s,admin,command("approveDelivery",{deliveryId:legacyDelivery.id,priceId:"none"})));
    assert.throws(() => applyCommand(s,admin,command("updateShipment",{shipmentId:legacyShipment.id,status:"shipped"})));
    assert.equal(remainingWeight(s,legacyDelivery),0);
    assert.deepEqual(balance(s,legacyDelivery.growerId,"ILS"),{total:0,paid:0,remaining:0});
    const historicalCsv = traceCsv(s,"shipment",legacyShipment.id);
    const historicalLine = historicalCsv.split("\r\n").find(row => row.includes("LEGACY-D-"))!;
    assert.ok(historicalLine.includes('"غير معروف","غير معروف"'));
    assert.ok(historicalCsv.includes('"إجمالي الوزن المخصص كغ","غير معروف"'));
    assert.ok(!historicalCsv.includes("undefined"));
    const historicalStatement = traceCsv(s,"statement",s.payments[0]!.growerId);
    assert.ok(historicalStatement.includes("مستبعدة من رصيد المستحقات"));
    assert.ok(historicalStatement.includes("غير مؤكد"));

    const growerCommand = await run("addGrower",{name:"Rollback grower",village:"Test",phone:"123",hectares:2.5});
    const growerId = s.growers.at(-1)!.id;
    assert.match(growerId,/^\d+$/);
    assert.equal(s.growers.at(-1)!.hectares,2.5);
    assert.equal(s.audit.at(-1)!.entityId,growerId);
    const count = s.growers.length;
    applyCommand(s,admin,growerCommand); // repeated request stays idempotent after reload
    assert.equal(s.growers.length,count);
    await run("addDelivery",{growerId,crop:"رمان",weight:42.5,date:"2026-10-20"});
    const deliveryId = s.deliveries.at(-1)!.id;
    await run("evaluate",{deliveryId,grade:"A",acceptedWeight:40,reason:""});
    await run("evaluate",{deliveryId,grade:"A",acceptedWeight:39.999,reason:"Reweighed"});
    await run("addPrice",{crop:"رمان",grade:"A",unitPrice:2,currency:"JOD",effectiveFrom:"2026-10-01"});
    await run("approveDelivery",{deliveryId,priceId:s.prices.at(-1)!.id});
    await run("addPayment",{growerId,season:"2026",amount:10,currency:"JOD",date:"2026-10-21",method:"cash",reference:randomUUID()});
    const paymentId = s.payments.at(-1)!.id;
    assert.deepEqual(balance(s,growerId,"JOD"),{total:80,paid:10,remaining:70});
    const payment = await client.query("SELECT amount_ils,season,workflow FROM payments WHERE payment_id=$1",[paymentId]);
    assert.equal(payment.rows[0].amount_ils,null);
    assert.equal(payment.rows[0].season,"2026");
    assert.equal(payment.rows[0].workflow.foreignAmount,10);
    assert.throws(() => applyCommand(s,admin,command("addPayment",{growerId,amount:1,currency:"JOD",date:"2026-10-21",method:"cash",reference:randomUUID()})));
    await run("addDelivery",{growerId,crop:"رمان",weight:10,date:"2026-10-20"});
    const ilsDeliveryId = s.deliveries.at(-1)!.id;
    await run("evaluate",{deliveryId:ilsDeliveryId,grade:"A",acceptedWeight:10,reason:""});
    await run("addPrice",{crop:"رمان",grade:"A",unitPrice:2,currency:"ILS",effectiveFrom:"2026-10-01"});
    await run("approveDelivery",{deliveryId:ilsDeliveryId,priceId:s.prices.at(-1)!.id});
    await run("addPayment",{growerId,season:"2026",amount:5,currency:"ILS",date:"2026-10-21",method:"cash",reference:randomUUID()});
    const ilsPayment = await client.query("SELECT amount_ils,paid_date::text,workflow FROM payments WHERE payment_id=$1",[s.payments.at(-1)!.id]);
    assert.equal(Number(ilsPayment.rows[0].amount_ils),5);
    assert.equal(ilsPayment.rows[0].paid_date,"2026-10-21");
    assert.ok(!("foreignAmount" in ilsPayment.rows[0].workflow));
    assert.deepEqual(balance(s,growerId,"ILS"),{total:20,paid:5,remaining:15});
    await run("addBuyer",{name:"Rollback buyer",country:"PS",contractStatus:"signed",requiresCertification:true,contactEmail:"test@example.com",notes:"Test"});
    const buyerId = s.buyers.at(-1)!.id;
    await run("createShipment",{buyerId,destination:"PS",date:"2026-10-22",lines:[{deliveryId,weight:20.123}]});
    const shipmentId = s.shipments.at(-1)!.id;
    assert.equal(s.shipments.at(-1)!.buyerId,buyerId);
    assert.equal(s.shipments.at(-1)!.certificationRequired,true);
    await run("updateShipment",{shipmentId,status:"shipped"});
    const relation = await client.query("SELECT s.buyer_id,sd.delivery_id,sd.allocated_weight_kg FROM shipments s JOIN shipment_deliveries sd USING(shipment_id) WHERE s.shipment_id=$1",[shipmentId]);
    assert.equal(String(relation.rows[0].buyer_id),buyerId);
    assert.equal(String(relation.rows[0].delivery_id),deliveryId);
    assert.equal(Number(relation.rows[0].allocated_weight_kg),20.123);
    assert.equal(s.deliveries.find(d => d.id === deliveryId)!.evaluations.length,2);
    assert.equal(remainingWeight(s,s.deliveries.find(d => d.id === deliveryId)!),19.876);
    const storedLedger = await client.query("SELECT data FROM trace_ledgers WHERE id=1");
    for (const key of ["growers","buyers","deliveries","payments","shipments"]) assert.ok(!(key in storedLedger.rows[0].data));
    assert.deepEqual(storedLedger.rows[0].data.staff,raw.rows[0].data.staff);
    // A complete second-tenant lifecycle shares global IDs, never references.
    await client.query("SAVEPOINT tenant_test");
    const tenant = await client.query("INSERT INTO cooperatives(name) VALUES('Rollback tenant') RETURNING id");
    const cooperativeId = Number(tenant.rows[0].id);
    await client.query("INSERT INTO trace_ledgers(id,data) VALUES($1,$2::jsonb)",[cooperativeId,JSON.stringify(ledgerMetadata(await readRelationalState(client,{},cooperativeId)))]);
    let other = await readRelationalState(client,{},cooperativeId);
    for (const key of ["growers","buyers","deliveries","payments","shipments"] as const) assert.deepEqual(other[key],[]);
    const otherRun = async (action: TraceCommand["action"], payload: Record<string,unknown>) => {
      const before = structuredClone(other);
      applyCommand(other,admin,{action,payload,version:other.version,requestId:randomUUID()},"2026-10-21T10:00:00Z");
      await persistRelationalState(client,before,other,cooperativeId);
      other = await readRelationalState(client,ledgerMetadata(other),cooperativeId);
    };
    await otherRun("addGrower",{name:"Isolated grower",village:"Other",phone:"123"});
    const otherGrower = other.growers[0]!.id;
    assert.ok(Number(otherGrower)>Math.max(...s.growers.map(g=>Number(g.id))));
    await otherRun("addDelivery",{growerId:otherGrower,crop:"رمان",weight:10,date:"2026-10-20"});
    const beforeCorrection = structuredClone(other);
    other.growers[0]!.name = "Corrected grower";
    other.growers[0]!.phone = "456";
    other.deliveries[0]!.weight = 11.25;
    other.deliveries[0]!.date = "2026-10-21";
    await persistRelationalState(client,beforeCorrection,other,cooperativeId);
    other = await readRelationalState(client,ledgerMetadata(other),cooperativeId);
    assert.equal(other.growers[0]!.name,"Corrected grower");
    assert.equal(other.growers[0]!.phone,"456");
    assert.equal(other.deliveries[0]!.weight,11.25);
    assert.equal(other.deliveries[0]!.date,"2026-10-21");
    const illegalHistorical = structuredClone(s);
    illegalHistorical.growers[0]!.name = "Forbidden historical correction";
    await assert.rejects(persistRelationalState(client,s,illegalHistorical),/تاريخي/);
    await otherRun("addBuyer",{name:"Isolated buyer",country:"PS",contractStatus:"signed",requiresCertification:false,contactEmail:"other@example.com",notes:""});
    assert.throws(()=>applyCommand(other,admin,{action:"addDelivery",payload:{growerId,crop:"رمان",weight:1,date:"2026-10-20"},version:other.version,requestId:randomUUID()}));
    const rejectForeign = async (sql: string, values: unknown[]) => {
      await client.query("SAVEPOINT forged");
      await assert.rejects(client.query(sql,values),(error: unknown)=>(error as {code:string}).code==="23503");
      await client.query("ROLLBACK TO SAVEPOINT forged");
    };
    await rejectForeign("UPDATE deliveries SET grower_id=$1 WHERE delivery_id=$2",[growerId,other.deliveries[0]!.id]);
    await rejectForeign("INSERT INTO payments(payment_id,grower_id,cooperative_id) VALUES(2147483647,$1,$2)",[growerId,cooperativeId]);
    await rejectForeign("INSERT INTO shipments(shipment_id,buyer_id,cooperative_id) VALUES(2147483647,$1,$2)",[buyerId,cooperativeId]);
    await client.query("INSERT INTO shipments(shipment_id,buyer_id,cooperative_id) VALUES(2147483647,$1,$2)",[other.buyers[0]!.id,cooperativeId]);
    await rejectForeign("INSERT INTO shipment_deliveries(shipment_id,delivery_id,cooperative_id) VALUES(2147483647,$1,$2)",[deliveryId,cooperativeId]);
    await rejectForeign("INSERT INTO shipment_deliveries(shipment_id,delivery_id,cooperative_id) VALUES($1,$2,$3)",[shipmentId,other.deliveries[0]!.id,cooperativeId]);
    const firstAgain = await readRelationalState(client,ledgerMetadata(s));
    assert.deepEqual(firstAgain,s);
    assert.ok(!firstAgain.growers.some(g=>g.id===otherGrower));
    await client.query("ROLLBACK TO SAVEPOINT tenant_test");
    const currentSnapshot = await snapshot() as Record<string, unknown[]>;
    const originalSnapshot = original as Record<string, unknown[]>;
    for (const [key,size] of [["growers",18],["deliveries",64],["payments",18],["buyers",5],["shipments",5],["links",36]] as const) {
      assert.deepEqual(currentSnapshot[key]!.slice(0,size),originalSnapshot[key]);
    }
  } finally {
    try {
      await client.query("ROLLBACK");
      if (original) assert.deepEqual(await snapshot(),original);
    } finally {
      client.release();
      await pool.end();
    }
  }
});

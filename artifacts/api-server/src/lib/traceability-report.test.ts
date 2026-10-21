import { test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { GetTraceabilityReportResponse } from "@workspace/api-zod";
import { readTraceabilityReport, traceabilityReasons } from "./traceability-report";
import { completeAbsentGrade } from "./official-payments";

test("completeness requires all source fields and explicitly legible records", () => {
  const valid = {id:1,growerId:1,growerName:"Grower",village:null,date:"2026-08-17",weightKg:12,grade:"A",graderName:"Grader",legible:true,notes:null};
  assert.deepEqual(traceabilityReasons(valid),[]);
  for (const key of ["growerId","date","weightKg","grade","graderName","legible"] as const)
    assert.ok(traceabilityReasons({...valid,[key]:null}).length);
  assert.ok(traceabilityReasons({...valid,legible:false}).includes("السجل غير مقروء"));
  assert.ok(traceabilityReasons({...valid,graderName:" "}).length);
  assert.equal(traceabilityReasons({...valid,grade:null,legible:false}).length,2);
});

test("all linked source rows, exact totals and read-only reporting; grade completion does not imply legibility", async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const tenant = (await c.query("SELECT cooperative_id FROM shipments LIMIT 1")).rows[0].cooperative_id;
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE",[tenant]);
    await c.query("LOCK TABLE deliveries,shipments,shipment_deliveries IN SHARE ROW EXCLUSIVE MODE");
    const snapshots = async () => (await c.query(`SELECT
      (SELECT jsonb_agg(to_jsonb(d) ORDER BY delivery_id) FROM deliveries d WHERE cooperative_id=$1) deliveries,
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY shipment_id) FROM shipments s WHERE cooperative_id=$1) shipments,
      (SELECT jsonb_agg(to_jsonb(l) ORDER BY shipment_id,delivery_id) FROM shipment_deliveries l WHERE cooperative_id=$1) links,
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY payment_id) FROM payments p WHERE cooperative_id=$1) payments`,[tenant])).rows[0];
    const before = await snapshots();
    const r = GetTraceabilityReportResponse.parse(await readTraceabilityReport(c,tenant));
    assert.ok(r.generationMs > 0);
    assert.ok(Number.isFinite(Date.parse(r.generatedAt)));
    const actual = (await c.query(`SELECT s.shipment_id,s.total_weight_kg,s.certification_required,b.buyer_name,b.country,b.contract_status,
      count(d.delivery_id)::integer total,sum(d.gross_weight_kg) linked,
      count(*) FILTER (WHERE d.grower_id IS NOT NULL AND d.delivery_date IS NOT NULL AND d.gross_weight_kg IS NOT NULL
        AND nullif(trim(d.grade),'') IS NOT NULL AND nullif(trim(d.grader_name),'') IS NOT NULL AND d.legible IS TRUE)::integer complete
      FROM shipments s LEFT JOIN buyer_crm b ON b.buyer_id=s.buyer_id AND b.cooperative_id=s.cooperative_id
      LEFT JOIN shipment_deliveries l ON l.shipment_id=s.shipment_id AND l.cooperative_id=s.cooperative_id
      LEFT JOIN deliveries d ON d.delivery_id=l.delivery_id AND d.cooperative_id=l.cooperative_id WHERE s.cooperative_id=$1
      GROUP BY s.shipment_id,s.total_weight_kg,s.certification_required,b.buyer_name,b.country,b.contract_status ORDER BY s.shipment_id`,[tenant])).rows;
    assert.equal(r.shipments.length,actual.length);
    for (const s of r.shipments) {
      const a = actual.find(a=>a.shipment_id===s.id)!;
      assert.equal(s.deliveryCount,a.total);
      assert.equal(s.completeCount,a.complete);
      assert.equal(s.ready,a.total>0 && a.total===a.complete);
      assert.equal(s.reportedWeightKg,Number(a.total_weight_kg));
      assert.equal(s.linkedWeightKg,Number(a.linked));
      assert.equal(s.buyerName,a.buyer_name);
      assert.equal(s.buyerCountry,a.country);
      assert.equal(s.contractStatus,a.contract_status);
      assert.equal(s.certificationRequired,a.certification_required);
      assert.equal(s.deliveries.length,s.growerTotals.reduce((n,g)=>n+g.count,0));
      assert.equal(s.deliveries.length,s.gradeTotals.reduce((n,g)=>n+g.count,0));
      assert.equal(Math.round(s.growerTotals.reduce((n,g)=>n+(g.weightKg ?? 0),0)*100),Math.round(s.linkedWeightKg!*100));
    }
    assert.deepEqual(await snapshots(),before,"Report itself must not write data");
    await assert.rejects(readTraceabilityReport(c,-1),/غير موجود/);
    const target = r.shipments.flatMap(s=>s.deliveries).find(d=>d.grade===null && d.legible===false)!;
    assert.ok(target);
    const source = r.shipments.flatMap(s=>s.deliveries).find(d=>d.grade && d.graderName)!;
    await completeAbsentGrade(c,{id:"trace-test",name:"Trace test",cooperativeId:tenant},target.id,source.grade!,source.graderName!);
    const after = await readTraceabilityReport(c,tenant);
    const changed = after.shipments.flatMap(s=>s.deliveries).find(d=>d.id===target.id)!;
    assert.equal(changed.grade,source.grade);
    assert.equal(changed.complete,false);
    assert.deepEqual(changed.reasons,["السجل غير مقروء"]);
    assert.deepEqual((await snapshots()).payments,before.payments);
    await c.query("ROLLBACK");
    assert.deepEqual(await snapshots(),before);
  } finally {
    await c.query("ROLLBACK"); c.release(); await pool.end();
  }
});

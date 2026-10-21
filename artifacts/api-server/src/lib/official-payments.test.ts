import { test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { GetOfficialPaymentsReportResponse } from "@workspace/api-zod";
import { readOfficialPayments, completeAbsentGrade } from "./official-payments";

test("official seasonal values, source rows, missing-grade audit and unchanged payments", async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const tenant = (await c.query("SELECT cooperative_id FROM payments LIMIT 1")).rows[0].cooperative_id;
    // Same ordering as other write operations: cooperative first, then deliveries.
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE",[tenant]);
    await c.query("LOCK TABLE deliveries,payments,shipment_deliveries,shipments IN SHARE ROW EXCLUSIVE MODE");
    const snapshot = async () => (await c.query(`SELECT
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY payment_id) FROM payments p WHERE cooperative_id=$1) AS payments,
      (SELECT jsonb_agg(to_jsonb(d) ORDER BY delivery_id) FROM deliveries d WHERE cooperative_id=$1) AS deliveries`,[tenant])).rows[0];
    const before = await snapshot();
    const report = GetOfficialPaymentsReportResponse.parse(await readOfficialPayments(c,tenant));
    const dates = (await c.query("SELECT min(delivery_date)::text start,max(delivery_date)::text finish FROM deliveries WHERE cooperative_id=$1",[tenant])).rows[0];
    assert.equal(report.dateFrom,dates.start);
    assert.equal(report.dateTo,dates.finish);
    assert.equal(report.seasons.length,1);
    const records = (await c.query("SELECT * FROM payments WHERE cooperative_id=$1 AND season=$2",[tenant,report.season])).rows;
    for (const p of records) {
      const g = report.growers.find(g => g.id === p.grower_id)!;
      assert.equal(g.shareKg,Number(p.calculated_share_kg));
      assert.equal(g.amountIls,Number(p.amount_ils));
      assert.equal(g.status,p.dispute_flag ? "disputed" : p.paid_date ? "paid" : "unpaid");
      assert.equal(g.impliedRate,g.shareKg! > 0 ? g.amountIls! / g.shareKg! : null);
      assert.equal(g.deliveries.length,g.gradeBreakdown.reduce((n,b)=>n+b.count,0));
      assert.equal(g.differenceKg,Math.round((g.grossWeightKg! - g.shareKg!) * 100)/100);
    }
    const directMissing = Number((await c.query("SELECT count(*) n FROM deliveries WHERE cooperative_id=$1 AND grade IS NULL",[tenant])).rows[0].n);
    assert.equal(report.growers.flatMap(g=>g.deliveries).filter(d=>d.grade===null).length,directMissing);
    const directUnshipped = Number((await c.query("SELECT count(*) n FROM deliveries d WHERE cooperative_id=$1 AND NOT EXISTS (SELECT 1 FROM shipment_deliveries l WHERE l.cooperative_id=d.cooperative_id AND l.delivery_id=d.delivery_id)",[tenant])).rows[0].n);
    assert.equal(report.unshippedCount,directUnshipped);
    for (const sh of report.shipments) {
      const r = (await c.query(`SELECT s.total_weight_kg,sum(d.gross_weight_kg) linked FROM shipments s
        JOIN shipment_deliveries l ON l.shipment_id=s.shipment_id AND l.cooperative_id=s.cooperative_id
        JOIN deliveries d ON d.delivery_id=l.delivery_id AND d.cooperative_id=l.cooperative_id
        WHERE s.cooperative_id=$1 AND s.shipment_id=$2 GROUP BY s.total_weight_kg`,[tenant,sh.id])).rows[0];
      if (r) { assert.equal(sh.reportedWeightKg,Number(r.total_weight_kg)); assert.equal(sh.linkedWeightKg,Number(r.linked)); }
    }
    await assert.rejects(readOfficialPayments(c,tenant,"not-a-season"),/الموسم/);
    await assert.rejects(readOfficialPayments(c,-1),/لا توجد/);
    const target = report.growers.flatMap(g=>g.deliveries).find(d=>d.grade===null)!;
    assert.ok(target);
    const grower = report.growers.find(g=>g.deliveries.some(d=>d.id===target.id))!;
    const actor = {id:"transactional-test",name:"Grade completion test",cooperativeId:tenant};
    await assert.rejects(completeAbsentGrade(c,{...actor,cooperativeId:-1},target.id,report.grades[0],report.graders[0]),/غير موجود/);
    await assert.rejects(completeAbsentGrade(c,actor,target.id,"invented",report.graders[0]),/السجلات/);
    await completeAbsentGrade(c,actor,target.id,report.grades[0],report.graders[0]);
    await assert.rejects(completeAbsentGrade(c,actor,target.id,report.grades[0],report.graders[0]),/بالفعل/);
    const after = await snapshot();
    assert.deepEqual(after.payments,before.payments,"No official amount, share, status, or dispute changes");
    const old = before.deliveries.find((d: {delivery_id:number})=>d.delivery_id===target.id);
    const updated = after.deliveries.find((d: {delivery_id:number})=>d.delivery_id===target.id);
    assert.deepEqual({...updated,grade:old.grade,grader_name:old.grader_name},old,"Only grade/grader change, preserve source notes, legible, workflow and weights");
    const next = await readOfficialPayments(c,tenant);
    const nextGrower = next.growers.find(g=>g.id===grower.id)!;
    assert.equal(nextGrower.amountIls,grower.amountIls);
    assert.equal(nextGrower.shareKg,grower.shareKg);
    assert.equal(nextGrower.paymentReview,true);
    const nextDelivery = nextGrower.deliveries.find(d=>d.id===target.id)!;
    assert.ok(nextDelivery.gradeCompletedAt);
    assert.equal(nextDelivery.gradeRecordedBy,actor.name);
    const audit = (await c.query("SELECT before,after,actor_id,created_at FROM structured_audit WHERE cooperative_id=$1 AND entity_type='delivery' AND entity_id=$2 AND action='completeDeliveryGrade' ORDER BY id DESC LIMIT 1",[tenant,String(target.id)])).rows[0];
    assert.equal(audit.before.grade,null);
    assert.equal(audit.after.grade,report.grades[0]);
    assert.equal(audit.actor_id,actor.id);
    assert.ok(audit.created_at);
    await c.query("ROLLBACK");
    assert.deepEqual(await snapshot(),before,"All test changes rolled back");
  } finally {
    await c.query("ROLLBACK");
    c.release();
    await pool.end();
  }
});

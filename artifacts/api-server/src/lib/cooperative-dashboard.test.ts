import { test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { GetCooperativeDashboardResponse } from "@workspace/api-zod";
import { readCooperativeDashboard } from "./cooperative-dashboard";
import { readTraceabilityReport, traceabilityReasons } from "./traceability-report";

test("dashboard uses last delivery per paid payment, full calendar and shared completeness rules", async () => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const tenant = (await c.query("SELECT cooperative_id FROM payments LIMIT 1")).rows[0].cooperative_id;
    const r = GetCooperativeDashboardResponse.parse(await readCooperativeDashboard(c,tenant));
    const source = (await c.query("SELECT * FROM deliveries WHERE cooperative_id=$1",[tenant])).rows;
    const payments = (await c.query("SELECT grower_id,paid_date::text,dispute_flag FROM payments WHERE cooperative_id=$1 AND season IS NOT DISTINCT FROM $2",[tenant,r.season])).rows;
    const dates = (await c.query("SELECT delivery_date::text,grower_id FROM deliveries WHERE cooperative_id=$1",[tenant])).rows;
    const last = new Map<number,string>();
    for (const d of dates) if (d.delivery_date && (!last.has(d.grower_id) || last.get(d.grower_id)! < d.delivery_date)) last.set(d.grower_id,d.delivery_date);
    const intervals = payments.filter(p=>p.paid_date!==null && last.has(p.grower_id))
      .map(p=>(Date.parse(`${p.paid_date}T00:00:00Z`)-Date.parse(`${last.get(p.grower_id)}T00:00:00Z`))/86400000);
    assert.equal(r.averagePaymentDays,intervals.length ? intervals.reduce((a,b)=>a+b,0)/intervals.length : null);
    assert.equal(r.paidIncludedCount,intervals.length);
    assert.equal(r.paidMissingDeliveryCount,payments.filter(p=>p.paid_date!==null && !last.has(p.grower_id)).length);
    assert.equal(r.unpaidCount,payments.filter(p=>p.paid_date===null).length);
    assert.equal(r.disputeCount,payments.filter(p=>p.dispute_flag===true).length);
    assert.equal(r.totalPayments,payments.length);
    assert.equal(r.totalDeliveries,source.length);
    const incomplete = source.filter(d=>traceabilityReasons({
      id:d.delivery_id,growerId:d.grower_id,growerName:null,village:null,
      date:d.delivery_date ? String(d.delivery_date) : null,
      weightKg:d.gross_weight_kg===null ? null : Number(d.gross_weight_kg),grade:d.grade,
      graderName:d.grader_name,legible:d.legible,notes:d.notes,
    }).length);
    assert.equal(r.completeDeliveries,source.length-incomplete.length);
    assert.equal(r.incompleteDeliveries.length,incomplete.length);
    for (const d of r.incompleteDeliveries) assert.equal(d.notes,source.find(x=>x.delivery_id===d.id).notes);
    const dated = dates.filter(d=>d.delivery_date!==null);
    assert.equal(r.dailyDeliveries.reduce((n,d)=>n+d.count,0),dated.length);
    const dateCounts = new Map<string,number>();
    for (const d of dated) dateCounts.set(d.delivery_date,(dateCounts.get(d.delivery_date) ?? 0)+1);
    for (let i=0;i<r.dailyDeliveries.length;i++) {
      const day = r.dailyDeliveries[i];
      assert.equal(day.count,dateCounts.get(day.date) ?? 0);
      if (i>0) assert.equal(Date.parse(day.date)-Date.parse(r.dailyDeliveries[i-1].date),86400000);
    }
    assert.equal(r.dailyDeliveries[0]?.date,r.dateFrom);
    assert.equal(r.dailyDeliveries.at(-1)?.date,r.dateTo);
    const trace = await readTraceabilityReport(c,tenant);
    assert.equal(r.completeShipments,trace.shipments.filter(s=>s.ready).length);
    assert.equal(r.totalShipments,trace.shipments.length);
    assert.deepEqual(r.certificationShipments.map(s=>s.id),trace.shipments.filter(s=>s.certificationRequired===true).map(s=>s.id));
    assert.equal(r.disputedPayments.length,r.disputeCount);
    assert.equal(r.deliveryCompletenessPercent,r.totalDeliveries ? r.completeDeliveries/r.totalDeliveries*100 : 0);
    await assert.rejects(readCooperativeDashboard(c,-1),/غير موجود/);
    console.log(JSON.stringify({averageDays:r.averagePaymentDays,unpaid:r.unpaidCount,disputes:r.disputeCount,totalPayments:r.totalPayments,shipments:`${r.completeShipments}/${r.totalShipments}`,deliveries:`${r.completeDeliveries}/${r.totalDeliveries}`,calendarDays:r.dailyDeliveries.length}));
  } finally {
    await c.query("ROLLBACK"); c.release(); await pool.end();
  }
});

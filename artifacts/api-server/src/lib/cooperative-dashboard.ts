import type { PoolClient } from "@workspace/db";
import type { CooperativeDashboard } from "@workspace/api-zod";
import { traceabilityReasons, readTraceabilityReport } from "./traceability-report";
import { DomainError } from "./trace-domain";

/** All metrics share the same caller-owned, read-only database snapshot. */
export async function readCooperativeDashboard(c: PoolClient, cooperativeId: number): Promise<CooperativeDashboard> {
  const seasons = (await c.query("SELECT DISTINCT season FROM payments WHERE cooperative_id=$1 AND season IS NOT NULL ORDER BY season",[cooperativeId])).rows;
  if (seasons.length > 1) throw new DomainError("توجد عدة مواسم. يلزم تحديد موسم كل تسليم قبل حساب مؤشرات الموسم.",409);
  const season: string | null = seasons[0]?.season ?? null;
  const metrics = (await c.query(`WITH last_delivery AS (
    SELECT grower_id,max(delivery_date) last_date FROM deliveries WHERE cooperative_id=$1 GROUP BY grower_id
  ) SELECT
    avg(p.paid_date-l.last_date) FILTER (WHERE p.paid_date IS NOT NULL AND l.last_date IS NOT NULL) average_days,
    count(*) FILTER (WHERE p.paid_date IS NOT NULL AND l.last_date IS NOT NULL)::integer included_paid,
    count(*) FILTER (WHERE p.paid_date IS NOT NULL AND l.last_date IS NULL)::integer missing_delivery,
    count(*) FILTER (WHERE p.paid_date IS NULL)::integer unpaid,
    count(*) FILTER (WHERE p.dispute_flag IS TRUE)::integer disputes,
    count(*)::integer total
    FROM payments p LEFT JOIN last_delivery l ON l.grower_id=p.grower_id
    WHERE p.cooperative_id=$1 AND p.season IS NOT DISTINCT FROM $2`,[cooperativeId,season])).rows[0];
  const deliveries = (await c.query(`SELECT d.delivery_id,d.grower_id,g.grower_name,g.village,d.delivery_date::text,
    d.gross_weight_kg,d.grade,d.grader_name,d.legible,d.notes
    FROM deliveries d LEFT JOIN growers g ON g.grower_id=d.grower_id AND g.cooperative_id=d.cooperative_id
    WHERE d.cooperative_id=$1 ORDER BY d.delivery_date,d.delivery_id`,[cooperativeId])).rows;
  const incompleteDeliveries: CooperativeDashboard["incompleteDeliveries"] = [];
  for (const d of deliveries) {
    const reasons = traceabilityReasons({
      id:d.delivery_id,growerId:d.grower_id,growerName:d.grower_name,village:d.village,date:d.delivery_date,
      weightKg:d.gross_weight_kg == null ? null : Number(d.gross_weight_kg),grade:d.grade,graderName:d.grader_name,
      legible:d.legible,notes:d.notes,
    });
    if (reasons.length) incompleteDeliveries.push({id:d.delivery_id,growerId:d.grower_id,growerName:d.grower_name,notes:d.notes,reasons});
  }
  const range = (await c.query("SELECT min(delivery_date)::text start,max(delivery_date)::text finish FROM deliveries WHERE cooperative_id=$1",[cooperativeId])).rows[0];
  const daily = (await c.query(`WITH bounds AS (
    SELECT min(delivery_date) lo,max(delivery_date) hi FROM deliveries WHERE cooperative_id=$1
  ) SELECT days.day::date::text AS date,count(d.delivery_id)::integer AS count
    FROM bounds CROSS JOIN LATERAL generate_series(bounds.lo,bounds.hi,interval '1 day') days(day)
    LEFT JOIN deliveries d ON d.cooperative_id=$1 AND d.delivery_date=days.day::date
    GROUP BY days.day ORDER BY days.day`,[cooperativeId])).rows;
  const disputed = (await c.query(`SELECT p.payment_id,p.grower_id,g.grower_name,p.dispute_notes
    FROM payments p JOIN growers g ON g.grower_id=p.grower_id AND g.cooperative_id=p.cooperative_id
    WHERE p.cooperative_id=$1 AND p.season IS NOT DISTINCT FROM $2 AND p.dispute_flag IS TRUE ORDER BY p.payment_id`,[cooperativeId,season])).rows;
  const trace = await readTraceabilityReport(c,cooperativeId);
  const completeDeliveries = deliveries.length-incompleteDeliveries.length;
  return {
    season,dateFrom:range.start,dateTo:range.finish,
    averagePaymentDays:metrics.average_days === null ? null : Number(metrics.average_days),
    paidIncludedCount:metrics.included_paid,paidMissingDeliveryCount:metrics.missing_delivery,
    unpaidCount:metrics.unpaid,disputeCount:metrics.disputes,totalPayments:metrics.total,
    completeShipments:trace.shipments.filter(s=>s.ready).length,totalShipments:trace.shipments.length,
    certificationShipments:trace.shipments.filter(s=>s.certificationRequired===true).map(s=>({
      id:s.id,buyerName:s.buyerName,ready:s.ready,completeCount:s.completeCount,deliveryCount:s.deliveryCount,
    })),
    completeDeliveries,totalDeliveries:deliveries.length,
    deliveryCompletenessPercent:deliveries.length ? completeDeliveries/deliveries.length*100 : 0,
    dailyDeliveries:daily.map(d=>({date:d.date,count:d.count})),
    incompleteDeliveries,
    disputedPayments:disputed.map(p=>({id:p.payment_id,growerId:p.grower_id,growerName:p.grower_name,notes:p.dispute_notes})),
  };
}

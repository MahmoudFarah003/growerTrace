import { performance } from "node:perf_hooks";
import type { PoolClient } from "@workspace/db";
import type { TraceabilityDelivery, TraceabilityReport, TraceabilityShipment } from "@workspace/api-zod";
import { DomainError } from "./trace-domain";

type SourceDelivery = Omit<TraceabilityDelivery, "complete" | "reasons">;
export function traceabilityReasons(d: SourceDelivery): string[] {
  const reasons: string[] = [];
  if (d.growerId === null) reasons.push("المزارع غير مسجل");
  if (!d.date) reasons.push("تاريخ التسليم غير مسجل");
  if (d.weightKg === null) reasons.push("الوزن غير مسجل");
  if (d.grade === null || !d.grade.trim()) reasons.push("درجة الجودة غير مصنّفة");
  if (!d.graderName?.trim()) reasons.push("اسم المقيّم غير مسجل");
  if (d.legible !== true) reasons.push(d.legible === false ? "السجل غير مقروء" : "قابلية قراءة السجل غير موثقة");
  return reasons;
}
const num = (v: string | number | null): number | null => v == null ? null : Number(v);
const sum = (list: TraceabilityDelivery[]): number | null =>
  list.some(d => d.weightKg === null) ? null : list.reduce((n,d) => n + Math.round(d.weightKg! * 100),0) / 100;

/** Does not infer allocation weights, certification or source-record corrections. */
export async function readTraceabilityReport(c: PoolClient, cooperativeId: number): Promise<TraceabilityReport> {
  const start = performance.now();
  const coop = (await c.query("SELECT name FROM cooperatives WHERE id=$1",[cooperativeId])).rows[0];
  if (!coop) throw new DomainError("التعاونية غير موجودة",404);
  const shipments = await c.query(`SELECT s.shipment_id,s.ship_date::text,s.destination_country,s.total_weight_kg,s.certification_required,
    b.buyer_name,b.country AS buyer_country,b.contract_status
    FROM shipments s LEFT JOIN buyer_crm b ON b.buyer_id=s.buyer_id AND b.cooperative_id=s.cooperative_id
    WHERE s.cooperative_id=$1 ORDER BY s.shipment_id`,[cooperativeId]);
  const source = await c.query(`SELECT l.shipment_id,d.delivery_id,d.grower_id,g.grower_name,g.village,
    d.delivery_date::text,d.gross_weight_kg,d.grade,d.grader_name,d.legible,d.notes
    FROM shipment_deliveries l JOIN deliveries d ON d.delivery_id=l.delivery_id AND d.cooperative_id=l.cooperative_id
    LEFT JOIN growers g ON g.grower_id=d.grower_id AND g.cooperative_id=d.cooperative_id
    WHERE l.cooperative_id=$1 ORDER BY l.shipment_id,d.delivery_id`,[cooperativeId]);
  const result: TraceabilityShipment[] = shipments.rows.map(s => {
    const deliveries: TraceabilityDelivery[] = source.rows.filter(d => d.shipment_id === s.shipment_id).map(d => {
      const row: SourceDelivery = {
        id:d.delivery_id,growerId:d.grower_id,growerName:d.grower_name,village:d.village,
        date:d.delivery_date,weightKg:num(d.gross_weight_kg),grade:d.grade,graderName:d.grader_name,
        legible:d.legible,notes:d.notes,
      };
      const reasons = traceabilityReasons(row);
      return {...row,complete:reasons.length===0,reasons};
    });
    const completeCount = deliveries.filter(d => d.complete).length;
    const growerIds = [...new Set(deliveries.map(d => d.growerId))];
    const grades = [...new Set(deliveries.map(d => d.grade))];
    return {
      id:s.shipment_id,date:s.ship_date,buyerName:s.buyer_name,buyerCountry:s.buyer_country,
      contractStatus:s.contract_status,destination:s.destination_country,certificationRequired:s.certification_required,
      reportedWeightKg:num(s.total_weight_kg),linkedWeightKg:sum(deliveries),
      completeCount,deliveryCount:deliveries.length,
      completenessPercent:deliveries.length ? completeCount / deliveries.length * 100 : 0,
      ready:deliveries.length > 0 && completeCount===deliveries.length,
      deliveries,
      growerTotals:growerIds.map(growerId => {
        const list = deliveries.filter(d => d.growerId===growerId);
        return {growerId,growerName:list[0].growerName,count:list.length,weightKg:sum(list)};
      }),
      gradeTotals:grades.map(grade => {
        const list = deliveries.filter(d => d.grade===grade);
        return {grade,count:list.length,weightKg:sum(list)};
      }),
    };
  });
  return {cooperativeName:coop.name,generatedAt:new Date().toISOString(),generationMs:performance.now()-start,shipments:result};
}

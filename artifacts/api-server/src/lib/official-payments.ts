import type { PoolClient } from "@workspace/db";
import type { OfficialPaymentsReport, OfficialReportDelivery, OfficialReportGrower } from "@workspace/api-zod";
import { DomainError } from "./trace-domain";
import { audit } from "./auth";

const num = (v: string | number | null): number | null => v == null ? null : Number(v);
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sumKnown = (values: (number | null)[]) => values.some(v => v === null) ? null : round(values.reduce<number>((sum, v) => sum + (v ?? 0), 0));

/** A source report, never a pricing or entitlement calculation. Caller owns snapshot transaction. */
export async function readOfficialPayments(c: PoolClient, cooperativeId: number, selectedSeason?: string): Promise<OfficialPaymentsReport> {
  const seasonRows = await c.query("SELECT DISTINCT season FROM payments WHERE cooperative_id=$1 AND season IS NOT NULL ORDER BY season", [cooperativeId]);
  const seasons: string[] = seasonRows.rows.map(r => r.season);
  if (!seasons.length) throw new DomainError("لا توجد دفعات موسمية مسجلة بعد", 404);
  if (seasons.length !== 1) throw new DomainError("توجد عدة مواسم، ولا يحدد المخطط موسم كل تسليم. يلزم تحديد هذا الربط قبل عرض حسابات الموسم.", 409);
  const season = selectedSeason ?? seasons[0];
  if (!seasons.includes(season)) throw new DomainError("الموسم غير موجود", 404);
  const growers = await c.query("SELECT grower_id,grower_name,village FROM growers WHERE cooperative_id=$1 ORDER BY grower_name,grower_id", [cooperativeId]);
  const payments = await c.query("SELECT payment_id,grower_id,calculated_share_kg,amount_ils,paid_date::text,dispute_flag,dispute_notes FROM payments WHERE cooperative_id=$1 AND season=$2", [cooperativeId, season]);
  if (new Set(payments.rows.map(p => p.grower_id)).size !== payments.rows.length)
    throw new DomainError("توجد عدة قيم رسمية للمزارع في الموسم نفسه؛ لا يمكن جمعها دون تحديد المقصود بالسجلات.", 409);
  const source = await c.query(`SELECT d.delivery_id,d.grower_id,d.delivery_date::text,d.gross_weight_kg,d.delivery_value_ils,d.grade,d.grader_name,d.notes,d.legible,
    NOT EXISTS(SELECT 1 FROM shipment_deliveries sd WHERE sd.cooperative_id=d.cooperative_id AND sd.delivery_id=d.delivery_id) AS unshipped,
    a.created_at AS grade_completed_at,a.actor_name AS grade_recorded_by
    FROM deliveries d
    LEFT JOIN LATERAL (SELECT created_at,actor_name FROM structured_audit
      WHERE cooperative_id=d.cooperative_id AND entity_type='delivery' AND entity_id=d.delivery_id::text AND action='completeDeliveryGrade'
      ORDER BY id DESC LIMIT 1) a ON true
    WHERE d.cooperative_id=$1 ORDER BY d.delivery_date,d.delivery_id`, [cooperativeId]);
  const range = (await c.query("SELECT min(delivery_date)::text AS start,max(delivery_date)::text AS finish FROM deliveries WHERE cooperative_id=$1", [cooperativeId])).rows[0];
  const shipmentRows = await c.query(`SELECT s.shipment_id,s.destination_country,s.total_weight_kg,
    CASE WHEN count(sd.delivery_id)=0 THEN 0
      WHEN count(d.gross_weight_kg) <> count(sd.delivery_id) THEN NULL
      ELSE sum(d.gross_weight_kg) END AS linked_weight
    FROM shipments s LEFT JOIN shipment_deliveries sd ON sd.shipment_id=s.shipment_id AND sd.cooperative_id=s.cooperative_id
    LEFT JOIN deliveries d ON d.delivery_id=sd.delivery_id AND d.cooperative_id=sd.cooperative_id
    WHERE s.cooperative_id=$1 GROUP BY s.shipment_id,s.destination_country,s.total_weight_kg ORDER BY s.shipment_id`, [cooperativeId]);
  const rows: OfficialReportGrower[] = growers.rows.map(g => {
    const p = payments.rows.find(p => p.grower_id === g.grower_id);
    const deliveries: OfficialReportDelivery[] = source.rows.filter(d => d.grower_id === g.grower_id).map(d => ({
      id: d.delivery_id, date: d.delivery_date, weightKg: num(d.gross_weight_kg), grade: d.grade,
      deliveryValueIls: num(d.delivery_value_ils),
      graderName: d.grader_name, notes: d.notes, legible: d.legible, unshipped: d.unshipped,
      gradeCompletedAt: d.grade_completed_at?.toISOString() ?? null, gradeRecordedBy: d.grade_recorded_by ?? null,
    }));
    const grossWeightKg = sumKnown(deliveries.map(d => d.weightKg));
    const shareKg = num(p?.calculated_share_kg ?? null);
    const amountIls = num(p?.amount_ils ?? null);
    const grades = [...new Set(deliveries.map(d => d.grade))];
    return {
      id: g.grower_id, paymentId: p?.payment_id ?? null, name: g.grower_name, village: g.village, grossWeightKg, shareKg, amountIls,
      differenceKg: grossWeightKg === null || shareKg === null ? null : round(grossWeightKg - shareKg),
      impliedRate: shareKg !== null && shareKg > 0 && amountIls !== null ? amountIls / shareKg : null,
      status: !p ? "unrecorded" : p.dispute_flag === true ? "disputed" : p.paid_date !== null ? "paid" : "unpaid",
      paidDate: p?.paid_date ?? null, disputeFlag: p?.dispute_flag === true, disputeNotes: p?.dispute_notes ?? null,
      incomplete: deliveries.some(d => d.grade === null),
      paymentReview: deliveries.some(d => d.gradeCompletedAt !== null),
      gradeBreakdown: grades.map(grade => {
        const list = deliveries.filter(d => d.grade === grade);
        return { grade, count: list.length, weightKg: sumKnown(list.map(d => d.weightKg)) };
      }),
      deliveries,
    };
  });
  return {
    season, seasons, dateFrom: range.start, dateTo: range.finish,
    unshippedCount: source.rows.filter(d => d.unshipped).length,
    grades: [...new Set<string>(source.rows.map(d => d.grade).filter(g => g !== null))].sort(),
    graders: [...new Set<string>(source.rows.map(d => d.grader_name).filter(g => g !== null))].sort(),
    growers: rows,
    shipments: shipmentRows.rows.map(s => ({ id: s.shipment_id, destination: s.destination_country, reportedWeightKg: num(s.total_weight_kg), linkedWeightKg: num(s.linked_weight) })),
  };
}

/** Only fill an absent human decision; never replace a grade or change a payment. */
export async function completeAbsentGrade(c: PoolClient, actor: {id: string; name: string; cooperativeId: number}, deliveryId: number, grade: string, graderName: string) {
  grade = grade.trim(); graderName = graderName.trim();
  if (!grade || !graderName || grade.length > 200 || graderName.length > 200) throw new DomainError("اختر درجة الجودة واسم المقيّم");
  const found = await c.query("SELECT delivery_id,grade,grader_name,notes,legible FROM deliveries WHERE cooperative_id=$1 AND delivery_id=$2 FOR UPDATE", [actor.cooperativeId, deliveryId]);
  const old = found.rows[0];
  if (!old) throw new DomainError("التسليم غير موجود",404);
  if (old.grade !== null) throw new DomainError("سُجلت درجة جودة لهذا التسليم بالفعل؛ حدّث الصفحة للاطلاع عليها",409);
  const choices = (await c.query(`SELECT
    EXISTS(SELECT 1 FROM deliveries WHERE cooperative_id=$1 AND grade=$2) AS grade_exists,
    EXISTS(SELECT 1 FROM deliveries WHERE cooperative_id=$1 AND grader_name=$3) AS grader_exists`, [actor.cooperativeId,grade,graderName])).rows[0];
  if (!choices.grade_exists || !choices.grader_exists) throw new DomainError("اختر درجة الجودة والمقيّم من السجلات الموجودة");
  await c.query("UPDATE deliveries SET grade=$3,grader_name=$4 WHERE cooperative_id=$1 AND delivery_id=$2 AND grade IS NULL", [actor.cooperativeId,deliveryId,grade,graderName]);
  await audit(c,actor,"completeDeliveryGrade","delivery",String(deliveryId),
    {grade:old.grade,graderName:old.grader_name,notes:old.notes,legible:old.legible},
    {grade,graderName,paymentUnchanged:true});
}

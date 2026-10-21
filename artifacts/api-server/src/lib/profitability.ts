import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { PoolClient } from "@workspace/db";
import type { ShipmentSale, CoopCost, ProfitabilityReport } from "@workspace/api-zod";
import { audit } from "./auth";
import { effectivePermissions } from "./permissions";
import { DomainError } from "./trace-domain";

const money = z.string().regex(/^[0-9]{1,16}(\.[0-9]{1,2})?$/);
const rate = z.string().regex(/^[0-9]{1,10}(\.[0-9]{1,8})?$/).refine(s => /[1-9]/.test(s));
const id = z.number().int().positive().max(2147483647);
const notes = z.string().max(1000).nullable();
const requestId = z.string().uuid();
const edit = { reason: z.string().max(1000).refine(s => s.trim().length > 0), revision: id };
const saleFields = {
  saleAmount: money, currency: z.enum(["EUR", "SEK", "GBP", "CHF", "USD", "ILS"]),
  exchangeRateToIls: rate, notes, requestId,
};
const validIls = (s: { currency: string; exchangeRateToIls: string }) =>
  s.currency !== "ILS" || /^0*1(?:\.0+)?$/.test(s.exchangeRateToIls);
export function validCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith("0000")) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const costFields = {
  shipmentId: id.nullable(), description: z.string().max(500).refine(s => s.trim().length > 0),
  amountIls: money, costDate: z.string().refine(validCalendarDate), notes, requestId,
};
const schemas = {
  "shipment.sale.create": z.object({ shipmentId: id, ...saleFields }).strict().refine(validIls),
  "shipment.sale.update": z.object({ ...saleFields, ...edit }).strict().refine(validIls),
  "coop.cost.create": z.object(costFields).strict(),
  "coop.cost.update": z.object({ ...costFields, ...edit }).strict(),
};
export type ProfitabilityAction = keyof typeof schemas;
export function parseProfitabilityInput(action: ProfitabilityAction, value: unknown) {
  const result = schemas[action].safeParse(value);
  if (!result.success) throw new DomainError("تحقق من المبالغ ودقة الكسور والعملة وسعر التحويل والتاريخ والحقول المطلوبة؛ سعر الشيكل يجب أن يساوي ١");
  return result.data;
}

type Row = Record<string, any>;
const timestamp = (v: Date | string | null): string | null => v == null ? null : v instanceof Date ? v.toISOString() : new Date(v).toISOString();
const day = (v: Date | string | null): string | null => v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : v;
export function saleResource(r: Row): ShipmentSale {
  return {
    saleId: r.sale_id, shipmentId: r.shipment_id, saleAmount: r.sale_amount,
    currency: r.currency, exchangeRateToIls: r.exchange_rate_to_ils, saleValueIls: r.sale_value_ils,
    enteredBy: r.entered_by, enteredAt: timestamp(r.entered_at)!, updatedBy: r.updated_by,
    updatedAt: timestamp(r.updated_at), revision: r.revision, notes: r.notes,
  };
}
export function costResource(r: Row): CoopCost {
  return {
    costId: r.cost_id, shipmentId: r.shipment_id, description: r.description, amountIls: r.amount_ils,
    costDate: day(r.cost_date)!, enteredBy: r.entered_by, enteredAt: timestamp(r.entered_at)!,
    updatedBy: r.updated_by, updatedAt: timestamp(r.updated_at), revision: r.revision, notes: r.notes,
  };
}
const saleReturning = "*, ROUND(sale_amount * exchange_rate_to_ils, 2)::text AS sale_value_ils";
const costReturning = "*, cost_date::text AS cost_date";

/** Independent aggregates avoid multiplying costs/payments through shipment joins.
 * Never filters paid_date or infers seasons or payment-to-shipment allocations. */
export const profitabilityTotalsSql = `
WITH s AS (
  SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE sale_amount IS NULL OR exchange_rate_to_ils IS NULL) AS missing,
    SUM(ROUND(sale_amount * exchange_rate_to_ils, 2)) AS amount
  FROM shipment_sales WHERE cooperative_id=$1
), p AS (
  SELECT COUNT(*) FILTER (WHERE amount_ils IS NULL) AS missing,
    COALESCE(SUM(amount_ils),0)::numeric AS amount,
    SUM(calculated_share_kg) AS weight,
    COUNT(*) FILTER (WHERE calculated_share_kg IS NULL) AS missing_weight
  FROM payments WHERE cooperative_id=$1
), c AS (
  SELECT COALESCE(SUM(amount_ils),0)::numeric AS amount FROM coop_costs WHERE cooperative_id=$1
), h AS (
  SELECT COUNT(*) AS n, SUM(total_weight_kg) AS weight,
    COUNT(*) FILTER (WHERE total_weight_kg IS NULL) AS missing_weight
  FROM shipments WHERE cooperative_id=$1
)
SELECT CASE WHEN s.n=0 OR s.missing>0 THEN NULL ELSE s.amount::numeric(40,2)::text END AS sales,
  CASE WHEN p.missing>0 THEN NULL ELSE p.amount::numeric(40,2)::text END AS payments,
  c.amount::numeric(40,2)::text AS costs,
  CASE WHEN s.n=0 OR s.missing>0 OR p.missing>0 THEN NULL
    ELSE (s.amount-p.amount-c.amount)::numeric(40,2)::text END AS surplus,
  h.weight::text AS shipped_weight, p.weight::text AS payment_weight,
  s.missing AS missing_sales, p.missing AS missing_payments,
  h.missing_weight AS missing_shipment_weight, p.missing_weight AS missing_payment_weight
FROM s,p,c,h`;

export async function readProfitability(c: PoolClient, cooperativeId: number): Promise<ProfitabilityReport> {
  const shipments = (await c.query("SELECT shipment_id,ship_date::text,destination_country,total_weight_kg FROM shipments WHERE cooperative_id=$1 ORDER BY shipment_id", [cooperativeId])).rows;
  const sales = (await c.query(`SELECT ${saleReturning} FROM shipment_sales WHERE cooperative_id=$1 ORDER BY sale_id`, [cooperativeId])).rows.map(saleResource);
  const costs = (await c.query(`SELECT ${costReturning} FROM coop_costs WHERE cooperative_id=$1 ORDER BY coop_costs.cost_date,cost_id`, [cooperativeId])).rows.map(costResource);
  const t = (await c.query(profitabilityTotalsSql, [cooperativeId])).rows[0];
  const warnings: string[] = [];
  if (!sales.length) warnings.push("لم تُدخل أي مبيعات؛ الإيرادات والفائض غير متاحين.");
  if (sales.length < shipments.length) warnings.push("بعض الشحنات بلا مبيعات مسجلة؛ المبيعات المعروضة مجموع المعروف فقط والفائض غير نهائي.");
  if (BigInt(t.missing_payments) > 0n || BigInt(t.missing_sales) > 0n) warnings.push("توجد مبالغ مالية مصدرية ناقصة؛ الإجمالي المتأثر والفائض غير متاحين.");
  if (BigInt(t.missing_shipment_weight) > 0n) warnings.push("أوزان بعض الشحنات ناقصة؛ الوزن المعروض مجموع المعروف وليس إجماليًا مكتملًا.");
  if (BigInt(t.missing_payment_weight) > 0n) warnings.push("أوزان بعض الدفعات ناقصة؛ الوزن المعروض مجموع المعروف وليس إجماليًا مكتملًا.");
  return {
    shipments: shipments.map(r => ({ shipmentId: r.shipment_id, shipDate: day(r.ship_date), destinationCountry: r.destination_country,
      weightKg: r.total_weight_kg, sale: sales.find(s => s.shipmentId === r.shipment_id) ?? null })),
    costs, salesCount: sales.length, costCount: costs.length, shipmentCount: shipments.length, warnings,
    totals: { salesIls: t.sales, growerPaymentsIls: t.payments, costsIls: t.costs, surplusIls: t.surplus,
      shippedWeightKg: t.shipped_weight, paymentWeightKg: t.payment_weight },
  };
}

/** Transaction boundary; the only writes are new approved financial rows and their audit. */
export async function profitabilityMutation(c: PoolClient, identity: { id: string; cooperativeId: number },
  action: ProfitabilityAction, command: unknown, resourceId?: number): Promise<ShipmentSale | CoopCost> {
  const input = parseProfitabilityInput(action, command);
  const sale = action.startsWith("shipment.");
  const update = action.endsWith(".update");
  if (update && (!Number.isSafeInteger(resourceId) || resourceId! < 1 || resourceId! > 2147483647)) throw new DomainError("رقم السجل غير صالح");
  const table = sale ? "shipment_sales" : "coop_costs";
  const key = sale ? "sale_id" : "cost_id";
  const entityType = sale ? "shipment_sale" : "coop_cost";
  const returning = sale ? saleReturning : costReturning;
  const resource = sale ? saleResource : costResource;
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE", [identity.cooperativeId]);
    const member = (await c.query(`SELECT user_id,name,role,permissions FROM cooperative_memberships
      WHERE user_id=$1 AND cooperative_id=$2 AND active=true`, [identity.id, identity.cooperativeId])).rows[0];
    if (!member || member.role !== "admin" || !effectivePermissions(member.role, member.permissions).includes("read"))
      throw new DomainError("هذه العملية متاحة لمدير التعاونية فقط", 403);
    let current: Row | undefined;
    if (update) {
      current = (await c.query(`SELECT ${returning} FROM ${table} WHERE cooperative_id=$1 AND ${key}=$2 FOR UPDATE`, [identity.cooperativeId, resourceId])).rows[0];
      if (!current) throw new DomainError("السجل غير موجود في التعاونية", 404);
    }
    const shipmentId = "shipmentId" in input ? input.shipmentId : current?.shipment_id;
    if (shipmentId != null) {
      const shipment = (await c.query("SELECT shipment_id FROM shipments WHERE cooperative_id=$1 AND shipment_id=$2", [identity.cooperativeId, shipmentId])).rows[0];
      if (!shipment) throw new DomainError("الشحنة غير موجودة في التعاونية", 404);
    }
    // Only the four approved sources, scoped to tenant and actor. Replays also
    // verify resource/action and the complete original validated request.
    const replay = (await c.query(`SELECT action,entity_type,entity_id,after FROM structured_audit
      WHERE cooperative_id=$1 AND actor_id=$2 AND action IN ('shipment.sale.create','shipment.sale.update','coop.cost.create','coop.cost.update')
      AND after->>'requestId'=$3 ORDER BY id LIMIT 1`, [identity.cooperativeId, identity.id, input.requestId])).rows[0];
    if (replay) {
      if (replay.action !== action || replay.entity_type !== entityType ||
        (update && replay.entity_id !== String(resourceId)) || !isDeepStrictEqual(replay.after.requestPayload, input))
        throw new DomainError("استُخدم رقم الطلب لعملية مختلفة؛ حدّث الصفحة وأعد المحاولة", 409);
      const replayRow = (await c.query(`SELECT ${returning} FROM ${table} WHERE cooperative_id=$1 AND ${key}=$2 FOR UPDATE`, [identity.cooperativeId, replay.entity_id])).rows[0];
      if (!replayRow) throw new DomainError("السجل المرتبط بالطلب غير موجود", 409);
      await c.query("COMMIT");
      return resource(replayRow);
    }
    if (update && "revision" in input && input.revision !== current!.revision)
      throw new DomainError("تغيّر السجل منذ فتح النموذج؛ حدّث الصفحة وراجع القيم ثم أعد المحاولة", 409);
    if (sale && !update) {
      const duplicate = (await c.query("SELECT sale_id FROM shipment_sales WHERE cooperative_id=$1 AND shipment_id=$2 FOR UPDATE", [identity.cooperativeId, shipmentId])).rows[0];
      if (duplicate) throw new DomainError("توجد مبيعات مسجلة لهذه الشحنة؛ استخدم تعديل المبيعات بدل إضافة سجل آخر", 409);
    }
    let next: Row;
    if ("saleAmount" in input) {
      const values = [identity.cooperativeId, update ? resourceId : shipmentId, input.saleAmount, input.currency, input.exchangeRateToIls, input.notes, member.user_id];
      next = (await c.query(update
        ? `UPDATE shipment_sales SET sale_amount=$3,currency=$4,exchange_rate_to_ils=$5,notes=$6,updated_by=$7,updated_at=now(),revision=revision+1 WHERE cooperative_id=$1 AND sale_id=$2 RETURNING ${saleReturning}`
        : `INSERT INTO shipment_sales(cooperative_id,shipment_id,sale_amount,currency,exchange_rate_to_ils,notes,entered_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${saleReturning}`, values)).rows[0];
    } else {
      const values = [identity.cooperativeId, input.shipmentId, input.description, input.amountIls, input.costDate, input.notes, member.user_id];
      if (update) values.push(resourceId!);
      next = (await c.query(update
        ? `UPDATE coop_costs SET shipment_id=$2,description=$3,amount_ils=$4,cost_date=$5,notes=$6,updated_by=$7,updated_at=now(),revision=revision+1 WHERE cooperative_id=$1 AND cost_id=$8 RETURNING ${costReturning}`
        : `INSERT INTO coop_costs(cooperative_id,shipment_id,description,amount_ils,cost_date,notes,entered_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${costReturning}`, values)).rows[0];
    }
    const result = resource(next);
    await audit(c, { id: member.user_id, name: member.name, cooperativeId: identity.cooperativeId }, action, entityType, String(next[key]),
      current ? resource(current) : null, { ...result, requestId: input.requestId, requestPayload: input, ...("reason" in input ? { reason: input.reason } : {}) });
    await c.query("COMMIT");
    return result;
  } catch (error) {
    await c.query("ROLLBACK");
    if (sale && !update && (error as { code?: string }).code === "23505")
      throw new DomainError("توجد مبيعات مسجلة لهذه الشحنة؛ حدّث الصفحة واستخدم التعديل", 409);
    throw error;
  }
}

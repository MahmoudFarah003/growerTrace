import { randomUUID } from "node:crypto";
import { z } from "zod/v4";
import type { TraceState, Staff, TraceCommand, Delivery } from "@workspace/api-zod";
import { rolePermissions } from "./permissions";
import { inactiveMoneyActions, officialMoneyOnlyMessage } from "./official-money-policy";

export type Ledger = Omit<TraceState, "currentUser"> & { requests: string[] };
export class DomainError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export const initialLedger = (): Ledger => ({
  version: 0, growers: [], buyers: [], deliveries: [], prices: [], payments: [],
  shipments: [], staff: [], audit: [], requests: [],
});
const text = z.string().trim().min(1).max(200);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s,
  "تاريخ غير صالح",
);
const kg = z.number().finite().positive().max(1e7).refine(n => Math.abs(n * 1000 - Math.round(n * 1000)) < 0.00001, "الوزن حتى ثلاث منازل عشرية");
const amount = z.number().finite().positive().max(1e9).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, "المبلغ حتى منزلتين عشريتين");
// No coercion: blank input must be mapped to null by the caller, never to zero.
const deliveryValue = z.number().finite().nonnegative().max(9999999999.99)
  .refine(n => /^\d+(?:\.\d{1,2})?$/.test(String(n)), "قيمة التسليم حتى منزلتين عشريتين").nullable();
const currency = z.enum(["JOD", "USD", "ILS", "EUR"]);
const optionalText = z.string().trim().max(500).default("");
const intakeFields = {
  growerId: text,
  deliveryValueIls: deliveryValue.optional(),
  crop: optionalText,
  weight: kg.max(99999999.99).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, "وزن الاستلام حتى منزلتين عشريتين"),
  date: day,
  recordedGrade: text.optional(),
  intakeReference: z.uuid().optional(),
  graderName: text.optional(),
  receivedAt: z.iso.datetime({ offset: true }).optional(),
  notes: optionalText,
};
function validateRecordedIntake(s: Ledger, p: z.infer<typeof schemas.addDelivery>, now: string) {
  if (p.recordedGrade !== undefined || p.graderName !== undefined || p.receivedAt !== undefined) {
    if (!p.recordedGrade || !p.graderName || !p.receivedAt) throw new DomainError("اختر درجة الجودة والمقيّم وحدد تاريخ ووقت الاستلام");
    const grades = new Set(s.deliveries.flatMap(d => [d.recordedGrade, d.legacyGrade, ...d.evaluations.map(e => e.grade)]).filter(Boolean));
    const graders = new Set(s.deliveries.flatMap(d => [d.graderName, d.legacyGrader, ...d.evaluations.map(e => e.actor)]).filter(Boolean));
    if (!grades.has(p.recordedGrade)) throw new DomainError("اختر درجة جودة موجودة في سجلات التعاونية");
    if (!graders.has(p.graderName)) throw new DomainError("اختر اسم مقيّم موجودًا في سجلات التعاونية");
    if (Date.parse(p.receivedAt) > Date.parse(now) + 300000) throw new DomainError("لا يمكن تسجيل استلام بوقت مستقبلي");
    // Date is the staff's local calendar day; the stored instant is timezone-aware.
    if (Math.abs(Date.parse(p.date) - Date.parse(p.receivedAt)) > 36 * 3600000) throw new DomainError("تاريخ الاستلام لا يطابق الوقت المسجل");
  } else if (p.date > now.slice(0,10)) throw new DomainError("لا يمكن تسجيل استلام بتاريخ مستقبلي");
}
export const roles = ["admin", "receiver", "evaluator", "accountant", "shipping", "pending"] as const;
const schemas = {
  addGrower: z.object({ name: text, village: optionalText, phone: optionalText,
    hectares: z.number().finite().nonnegative().max(999999.99).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001).optional() }),
  addBuyer: z.object({ name: text, country: text, contractStatus: text, requiresCertification: z.boolean(), contactEmail: z.union([z.email(), z.literal("")]), notes: optionalText }),
  // The existing source gross_weight_kg column has two decimal places.
  addDelivery: z.object(intakeFields),
  evaluate: z.object({ deliveryId: text, grade: text, acceptedWeight: kg, reason: optionalText }),
  approveDelivery: z.object({ deliveryId: text, priceId: text }),
  addPrice: z.object({ crop: text, grade: text, unitPrice: amount, currency, effectiveFrom: day }),
  addPayment: z.object({ growerId: text, season: text, amount, currency, date: day, method: text, reference: text }),
  createShipment: z.object({ buyerId: text, destination: text, date: day, lines: z.array(z.object({ deliveryId: text, weight: kg })).min(1).max(1000) }),
  updateShipment: z.object({ shipmentId: text, status: z.enum(["preparing", "shipped", "delivered"]) }),
  setStaff: z.object({ userId: text, role: z.enum(roles) }),
  editGrower: z.object({ growerId: text, name: text, village: optionalText, phone: optionalText,
    hectares: z.number().finite().nonnegative().max(999999.99).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001).optional() }),
  editDelivery: z.object({ deliveryId: text, ...intakeFields, reason: optionalText }),
  setDeliveryValue: z.object({ deliveryId: text, deliveryValueIls: deliveryValue, expectedValue: deliveryValue, reason: text }),
};
const allowed: Record<TraceCommand["action"], string> = {
  addGrower: "farmers.create", editGrower: "farmers.edit", editDelivery: "deliveries.edit",
  setDeliveryValue: "deliveries.edit",
  addBuyer: "shipping", addDelivery: "deliveries.create", evaluate: "evaluation",
  approveDelivery: "approval", addPrice: "admin", addPayment: "finance",
  createShipment: "shipping", updateShipment: "shipping", setStaff: "admin",
};
const cents = (n: number) => Math.round(n * 100);
const grams = (n: number) => Math.round(n * 1000);
export function balance(s: Ledger, growerId: string, cur: string) {
  const total = s.deliveries.filter(d => d.growerId === growerId && !d.legacy && d.status === "approved" && d.currency === cur).reduce((n,d) => n + cents(d.amount ?? 0),0);
  const paid = s.payments.filter(p => p.growerId === growerId && p.currency === cur && !p.legacy && p.paidConfirmed !== false && !p.disputeFlag).reduce((n,p) => n + cents(p.amount),0);
  return { total: total / 100, paid: paid / 100, remaining: (total - paid) / 100 };
}
export function remainingWeight(s: Ledger, d: Delivery) {
  if (d.legacy || s.shipments.some(sh => sh.lines.some(l => l.deliveryId === d.id && l.allocationUnknown))) return 0;
  const used = s.shipments.flatMap(sh => sh.lines).filter(l => l.deliveryId === d.id).reduce((n,l) => n + grams(l.weight), 0);
  return (grams(d.evaluations.at(-1)?.acceptedWeight ?? 0) - used) / 1000;
}
function find<T extends {id: string}>(rows: T[], id: string): T {
  const row = rows.find(r => r.id === id);
  if (!row) throw new DomainError("السجل غير موجود", 404);
  return row;
}
export function applyCommand(s: Ledger, user: Staff, command: TraceCommand, now = new Date().toISOString()) {
  const permissions: readonly string[] = user.permissions ?? rolePermissions[user.role] ?? [];
  const canSetValue = command.action === "setDeliveryValue" && permissions.includes("read")
    && (permissions.includes("finance") || permissions.includes("deliveries.edit"));
  if (command.action === "setDeliveryValue" ? !canSetValue : !permissions.includes(allowed[command.action]))
    throw new DomainError("لا تملك صلاحية تنفيذ هذه العملية", 403);
  // Deliberately before replay handling: old idempotency keys cannot revive this path.
  if (inactiveMoneyActions.includes(command.action)) throw new DomainError(officialMoneyOnlyMessage,410);
  if (command.action === "setStaff") throw new DomainError("استخدم إدارة حسابات الموظفين لتعديل الصلاحيات", 403);
  if (s.requests.includes(command.requestId)) return s;
  if (command.version !== s.version) throw new DomainError("تغيرت البيانات. حدّث الصفحة وراجع المدخلات قبل إعادة الحفظ", 409);
  const parsed = schemas[command.action].strict().safeParse(command.payload);
  if (!parsed.success) throw new DomainError("تحقق من الحقول المطلوبة والتواريخ والأرقام");
  const id = randomUUID();
  let entityId: string = id;
  let details = "";
  let before: Record<string, unknown> | undefined;
  let after: Record<string, unknown> | undefined;
  switch (command.action) {
    case "setDeliveryValue": {
      const p = schemas.setDeliveryValue.parse(command.payload);
      const d = find(s.deliveries,p.deliveryId); entityId = d.id;
      const current = d.deliveryValueIls ?? null;
      if (current !== p.expectedValue) throw new DomainError("تغيرت قيمة التسليم. حدّث الصفحة وراجع القيمة قبل إعادة الحفظ",409);
      before = {deliveryValueIls:current};
      d.deliveryValueIls = p.deliveryValueIls;
      after = {deliveryValueIls:p.deliveryValueIls,reason:p.reason};
      details = `${d.number} — ${p.reason}`;
      break;
    }
    case "editGrower": {
      const {growerId, ...fields} = schemas.editGrower.parse(command.payload);
      const g = find(s.growers,growerId); entityId = g.id;
      if (g.legacy || s.deliveries.some(d => d.growerId === g.id && (d.legacy || d.status !== "received" || d.evaluations.length > 0))
        || s.payments.some(p => p.growerId === g.id)) throw new DomainError("لا يمكن تصحيح مزارع تاريخي أو مرتبط بتقييم أو مستحقات أو دفعات");
      before = {...g}; Object.assign(g,fields); after = {...g}; details = g.name; break;
    }
    case "editDelivery": {
      const {deliveryId,reason,...fields} = schemas.editDelivery.parse(command.payload);
      const d = find(s.deliveries,deliveryId); entityId = d.id;
      if (d.legacy || d.status !== "received" || d.evaluations.length || d.approvedAt || s.shipments.some(sh => sh.lines.some(l => l.deliveryId === d.id)))
        throw new DomainError("التصحيح متاح للتوريدات غير التاريخية قبل التقييم والاعتماد فقط");
      find(s.growers,fields.growerId);
      if (d.recordedGrade && (!fields.recordedGrade || !fields.graderName || !fields.receivedAt || !reason))
        throw new DomainError("يلزم إكمال بيانات الإيصال وسبب التعديل");
      if (fields.intakeReference && fields.intakeReference !== d.intakeReference) throw new DomainError("لا يمكن تغيير هوية الإيصال");
      validateRecordedIntake(s, fields, now);
      before = { ...structuredClone(d), deliveryValueIls:d.deliveryValueIls ?? null };
      Object.assign(d,fields); after = { ...fields, deliveryValueIls:d.deliveryValueIls ?? null, reason }; details = `${d.number}${reason ? ` — ${reason}` : ""}`; break;
    }
    case "addGrower": {
      const p = schemas.addGrower.parse(command.payload);
      s.growers.push({id, ...p, legacy:false}); after = p; details = p.name; break;
    }
    case "addBuyer": {
      const p = schemas.addBuyer.parse(command.payload);
      s.buyers.push({id, ...p}); details = p.name; break;
    }
    case "addDelivery": {
      const p = schemas.addDelivery.parse(command.payload);
      find(s.growers, p.growerId);
      if (p.intakeReference && s.deliveries.some(d => d.intakeReference === p.intakeReference))
        throw new DomainError("تم تسجيل هذا الإيصال مسبقًا؛ حدّث قائمة التسليمات",409);
      validateRecordedIntake(s, p, now);
      const number = `GT-${String(s.deliveries.length + 1).padStart(6, "0")}`;
      s.deliveries.push({id, number, ...p, deliveryValueIls:p.deliveryValueIls ?? null, createdBy: user.name, createdAt: now, status: "received", evaluations: []});
      before = {deliveryValueIls:null};
      after = {...p,deliveryValueIls:p.deliveryValueIls ?? null};
      details = number; break;
    }
    case "evaluate": {
      const p = schemas.evaluate.parse(command.payload);
      const d = find(s.deliveries, p.deliveryId); entityId = d.id;
      if (d.legacy) throw new DomainError("السجل تاريخي؛ يلزم تدقيق مصدره في مسار مراجعة مستقل قبل التقييم");
      if (d.status === "approved") throw new DomainError("التسليم معتمد؛ لا يمكن تغيير تقييمه بعد تثبيت المستحقات");
      if (grams(p.acceptedWeight) > grams(d.weight)) throw new DomainError("الوزن المقبول لا يتجاوز وزن التسليم");
      if (d.evaluations.length && !p.reason) throw new DomainError("اذكر سبب تعديل التقييم لحفظ أثر المراجعة");
      d.evaluations.push({ grade: p.grade, acceptedWeight: p.acceptedWeight, reason: p.reason, actor: user.name, at: now });
      d.status = "evaluated"; details = `${d.number}: ${p.grade} — ${p.reason}`; break;
    }
    case "addPrice": {
      const p = schemas.addPrice.parse(command.payload);
      s.prices.push({id, ...p, approvedBy: user.name, approvedAt: now});
      details = `${p.crop} / ${p.grade}: ${p.unitPrice} ${p.currency}`; break;
    }
    case "approveDelivery": {
      const p = schemas.approveDelivery.parse(command.payload);
      const d = find(s.deliveries, p.deliveryId); entityId = d.id;
      if (d.legacy) throw new DomainError("لا يمكن اعتماد تسليم تاريخي غير مراجع");
      const price = find(s.prices, p.priceId);
      const evaluation = d.evaluations.at(-1);
      if (d.status !== "evaluated" || !evaluation) throw new DomainError("يلزم تقييم بشري قبل الاعتماد");
      if (price.crop !== d.crop || price.grade !== evaluation.grade || price.effectiveFrom > d.date) throw new DomainError("قاعدة التسعير لا تطابق المحصول ودرجة الجودة وتاريخ التسليم");
      const value = Math.round(grams(evaluation.acceptedWeight) * cents(price.unitPrice) / 1000);
      if (!Number.isSafeInteger(value)) throw new DomainError("قيمة المستحق تتجاوز الحد المسموح");
      Object.assign(d, {status: "approved", pricingId: price.id, unitPrice: price.unitPrice,
        currency: price.currency, amount: value / 100, approvedBy: user.name, approvedAt: now});
      details = `${d.number}: ${evaluation.acceptedWeight} × ${price.unitPrice} = ${value / 100} ${price.currency}`; break;
    }
    case "addPayment": {
      const p = schemas.addPayment.parse(command.payload);
      find(s.growers,p.growerId);
      if (p.date > now.slice(0,10)) throw new DomainError("لا يمكن تسجيل سداد فعلي بتاريخ مستقبلي");
      if (cents(p.amount) > cents(balance(s,p.growerId,p.currency).remaining)) throw new DomainError("الدفعة تتجاوز الرصيد المستحق بهذه العملة");
      if (s.payments.some(x => x.reference === p.reference && x.method === p.method)) throw new DomainError("مرجع الدفع مسجل مسبقًا لهذه الطريقة");
      s.payments.push({id, ...p, paidConfirmed: true, actor: user.name, at: now});
      details = `${p.amount} ${p.currency} / ${p.reference}`; break;
    }
    case "createShipment": {
      const p = schemas.createShipment.parse(command.payload);
      const buyer = find(s.buyers,p.buyerId);
      if (new Set(p.lines.map(l => l.deliveryId)).size !== p.lines.length) throw new DomainError("لا تكرر نفس التسليم في الشحنة");
      for (const line of p.lines) {
        const d = find(s.deliveries,line.deliveryId);
        if (d.legacy || d.status !== "approved") throw new DomainError("تضم الشحنة تسليمات معتمدة غير تاريخية فقط");
        if (s.shipments.some(sh => sh.lines.some(l => l.deliveryId === d.id && l.allocationUnknown))) throw new DomainError("يوجد تخصيص تاريخي مجهول الوزن؛ يلزم مراجعته أولاً");
        if (grams(line.weight) > grams(remainingWeight(s,d))) throw new DomainError(`الوزن المخصص يتجاوز المتاح في ${d.number}`);
      }
      const number = `SH-${String(s.shipments.length + 1).padStart(6, "0")}`;
      s.shipments.push({id, number, ...p, buyer:buyer.name, certificationRequired:buyer.requiresCertification, status:"preparing",actor:user.name,at:now});
      details = number; break;
    }
    case "updateShipment": {
      const p = schemas.updateShipment.parse(command.payload);
      const sh = find(s.shipments,p.shipmentId); entityId = sh.id;
      if (sh.legacy) throw new DomainError("حالة الشحنة التاريخية غير موثقة؛ يلزم مسار مراجعة مستقل");
      const next = {preparing:"shipped",shipped:"delivered",delivered:null};
      if (next[sh.status] !== p.status) throw new DomainError("تسلسل الشحنة: تجهيز ثم شحن ثم تسليم");
      sh.status = p.status; details = `${sh.number}: ${p.status}`; break;
    }
  }
  // Append-only financial and source records: no destructive edit/delete commands.
  s.audit.push({id:randomUUID(),action:command.action,entityId,actor:user.name,actorId:user.id,
    cooperativeId:user.cooperativeId,at:now,details,before,after:after ?? parsed.data});
  s.requests.push(command.requestId);
  s.version += 1;
  return s;
}

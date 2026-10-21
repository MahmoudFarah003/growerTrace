import type { Ledger } from "./trace-domain";
import { balance, DomainError } from "./trace-domain";

function cell(value: unknown) {
  let text = String(value ?? "");
  // Untrusted names/references must not execute spreadsheet formulas.
  if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replaceAll('"', '""')}"`;
}
export function traceCsv(s: Ledger, kind: string, id: string) {
  const rows: unknown[][] = [];
  if (kind === "shipment") {
    const sh = s.shipments.find(x => x.id === id);
    if (!sh) throw new DomainError("الشحنة غير موجودة",404);
    rows.push(["GrowerTrace — ملف تتبع الشحنة",sh.number],["المشتري",sh.buyer],["الوجهة",sh.destination],["تاريخ الشحنة",sh.date],
      ["هذا الملف يوضح المصدر وفق سجلات التعاونية ولا يعد شهادة منشأ رسمية"],
      ["رقم التسليم","المزارع","القرية","تاريخ التسليم","المحصول","وزن التسليم كغ","الوزن المقبول كغ","الوزن المخصص للشحنة كغ","الدرجة","موظف التقييم","وقت التقييم"]);
    for (const line of sh.lines) {
      const d = s.deliveries.find(d => d.id === line.deliveryId)!;
      const g = s.growers.find(g => g.id === d.growerId)!;
      const e = d.evaluations.at(-1)!;
      rows.push([d.number,g.name,g.village,d.date,d.crop,d.weight,e.acceptedWeight,line.weight,e.grade,e.actor,e.at]);
    }
    rows.push(["إجمالي الوزن المخصص كغ",sh.lines.reduce((n,l) => n + Math.round(l.weight*1000),0)/1000]);
  } else if (kind === "statement") {
    const g = s.growers.find(g => g.id === id);
    if (!g) throw new DomainError("المزارع غير موجود",404);
    rows.push(["GrowerTrace — كشف المستحقات",g.name],["وقت إصدار الكشف",new Date().toISOString()],
      ["طريقة الحساب","الوزن المقبول × السعر المعتمد لكل كغ؛ تقريب إلى منزلتين عشريتين"],
      ["رقم التسليم","التاريخ","المحصول","الدرجة","وزن التسليم كغ","الوزن المقبول كغ","السعر لكل كغ","العملة","المستحق","رقم قاعدة التسعير","اعتمد بواسطة","وقت الاعتماد"]);
    const deliveries = s.deliveries.filter(d => d.growerId === id && d.status === "approved");
    for (const d of deliveries) {
      const e = d.evaluations.at(-1)!;
      rows.push([d.number,d.date,d.crop,e.grade,d.weight,e.acceptedWeight,d.unitPrice,d.currency,d.amount,d.pricingId,d.approvedBy,d.approvedAt]);
    }
    rows.push([],["المدفوعات المسجلة"],["التاريخ","المبلغ","العملة","الطريقة","المرجع","الموظف","وقت التسجيل"]);
    for (const p of s.payments.filter(p => p.growerId === id)) rows.push([p.date,p.amount,p.currency,p.method,p.reference,p.actor,p.at]);
    rows.push([],["العملة","إجمالي المستحق","المدفوع","المتبقي","الحالة"]);
    for (const cur of new Set(deliveries.map(d => d.currency!))) {
      const b = balance(s,id,cur);
      rows.push([cur,b.total,b.paid,b.remaining,b.remaining === 0 ? "مدفوع" : b.paid > 0 ? "مدفوع جزئياً" : "غير مدفوع"]);
    }
  } else throw new DomainError("نوع الملف غير معروف");
  return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
}

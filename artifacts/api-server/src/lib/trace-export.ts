import type { Ledger } from "./trace-domain";
import { balance, DomainError } from "./trace-domain";
import { officialMoneyOnlyMessage } from "./official-money-policy";

function cell(value: unknown) {
  let text = String(value ?? "");
  // Untrusted names/references must not execute spreadsheet formulas.
  if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replaceAll('"', '""')}"`;
}
export function traceCsv(s: Ledger, kind: string, id: string) {
  if (kind === "statement") throw new DomainError(officialMoneyOnlyMessage,410);
  const rows: unknown[][] = [];
  if (kind === "shipment") {
    const sh = s.shipments.find(x => x.id === id);
    if (!sh) throw new DomainError("الشحنة غير موجودة",404);
    rows.push(["GrowerTrace — ملف تتبع الشحنة",sh.number],["نوع السجل",sh.legacy ? "تاريخي — الحالة التشغيلية غير موثقة" : "تشغيلي"],
      ["المشتري",sh.buyer],["معرف المشتري",sh.buyerId],["الوجهة",sh.destination],["تاريخ الشحنة",sh.date],
      ["الوزن الإجمالي الوارد في المصدر (ليس مجموع تخصيصات موثقة)",sh.reportedWeight],
      ["هذا الملف يوضح المصدر وفق سجلات التعاونية ولا يعد شهادة منشأ رسمية"],
      ["درجات الجودة","A / B / C"],
      ["رقم التسليم","المزارع","القرية","تاريخ التسليم","المحصول","وزن التسليم كغ","الوزن المقبول كغ","الوزن المخصص للشحنة كغ","درجة الجودة المعاصرة","موظف التقييم","وقت التقييم","نوع السجل","درجة الجودة التاريخية","الفاحص التاريخي","ملاحظات المصدر"]);
    for (const line of sh.lines) {
      const d = s.deliveries.find(d => d.id === line.deliveryId);
      if (!d) throw new DomainError("رابط الشحنة يشير إلى تسليم غير موجود",500);
      const g = s.growers.find(g => g.id === d.growerId);
      if (!g) throw new DomainError("التسليم يشير إلى مزارع غير موجود",500);
      const e = d.evaluations.at(-1);
      rows.push([d.number,g.name,g.village,d.date,d.crop,d.weight,e?.acceptedWeight ?? "غير معروف",
        line.allocationUnknown ? "غير معروف" : line.weight,e?.grade?.trim() ? e.grade : "غير مصنّفة",e?.actor,e?.at,
        d.legacy ? "تاريخي — غير مراجع" : "تشغيلي",d.legacyGrade?.trim() ? d.legacyGrade : "غير مصنّفة",d.legacyGrader,d.legacyNotes]);
    }
    rows.push(["إجمالي الوزن المخصص كغ",sh.lines.some(l => l.allocationUnknown) ? "غير معروف" :
      sh.lines.reduce((n,l) => n + Math.round(l.weight*1000),0)/1000]);
  } else if (kind === "statement") {
    const g = s.growers.find(g => g.id === id);
    if (!g) throw new DomainError("المزارع غير موجود",404);
    rows.push(["GrowerTrace — كشف المستحقات",g.name],["وقت إصدار الكشف",new Date().toISOString()],
      ["طريقة الحساب","الوزن المقبول × السعر المعتمد لكل كغ؛ تقريب إلى منزلتين عشريتين"],
      ["درجات الجودة","A / B / C"],
      ["رقم التسليم","التاريخ","المحصول","درجة الجودة","وزن التسليم كغ","الوزن المقبول كغ","السعر لكل كغ","العملة","المستحق","رقم قاعدة التسعير","اعتمد بواسطة","وقت الاعتماد"]);
    const deliveries = s.deliveries.filter(d => d.growerId === id && !d.legacy && d.status === "approved");
    for (const d of deliveries) {
      const e = d.evaluations.at(-1)!;
      rows.push([d.number,d.date,d.crop,e.grade?.trim() ? e.grade : "غير مصنّفة",d.weight,e.acceptedWeight,d.unitPrice,d.currency,d.amount,d.pricingId,d.approvedBy,d.approvedAt]);
    }
    rows.push([],["المدفوعات المسجلة"],["التاريخ","المبلغ","العملة","الطريقة","المرجع","الموظف","وقت التسجيل"]);
    for (const p of s.payments.filter(p => p.growerId === id && !p.legacy)) rows.push([p.date,p.amount,p.currency,p.method,p.reference,p.actor,p.at]);
    rows.push([],["العملة","إجمالي المستحق","المدفوع","المتبقي","الحالة"]);
    for (const cur of new Set(deliveries.map(d => d.currency!))) {
      const b = balance(s,id,cur);
      rows.push([cur,b.total,b.paid,b.remaining,b.remaining === 0 ? "مدفوع" : b.paid > 0 ? "مدفوع جزئياً" : "غير مدفوع"]);
    }
    rows.push([],["تسليمات تاريخية — ليست مستحقات معتمدة؛ لا سعر ولا وزن مقبول موثق"],
      ["رقم التسليم","تاريخ المصدر","وزن التسليم كغ","درجة الجودة التاريخية","الفاحص التاريخي","ملاحظات المصدر"]);
    for (const d of s.deliveries.filter(d => d.growerId === id && d.legacy)) {
      rows.push([d.number,d.date,d.weight,d.legacyGrade?.trim() ? d.legacyGrade : "غير مصنّفة",d.legacyGrader,d.legacyNotes]);
    }
    rows.push([],["سجلات مالية تاريخية — دلالة المبلغ وتاريخ المصدر غير مؤكدة؛ مستبعدة من رصيد المستحقات التشغيلي"],
      ["الموسم","المبلغ المسجل ILS","تاريخ المصدر (ليس تأكيد سداد)","حصة محسوبة كغ في المصدر","اعتراض","ملاحظات الاعتراض","تأكيد السداد"]);
    for (const p of s.payments.filter(p => p.growerId === id && p.legacy)) {
      rows.push([p.season,p.recordedAmount,p.date,p.calculatedShareKg,p.disputeFlag == null ? "غير معروف" : p.disputeFlag ? "نعم" : "لا",p.disputeNotes,"غير مؤكد"]);
    }
  } else throw new DomainError("نوع الملف غير معروف");
  return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
}

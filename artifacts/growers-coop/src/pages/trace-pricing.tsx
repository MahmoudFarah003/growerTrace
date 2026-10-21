import { useState, type FormEvent } from "react";
import { Scale } from "lucide-react";
import { useTrace, can, money, dt, today, decimals, isDate, isCurrency, LEGACY_TARIFF_ENABLED } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

export const CURRENCIES = ["JOD", "ILS", "USD", "EUR"];

export default function Pricing() {
  return LEGACY_TARIFF_ENABLED ? <LegacyPricing /> : <Empty title="التعرفة معطّلة" body="المبالغ المعتمدة تؤخذ فقط من سجلات الدفعات الرسمية." href="/payments" cta="الدفعات الرسمية" />;
}

function LegacyPricing() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ crop: "", grade: "", unitPrice: "", currency: "", effectiveFrom: today() });
  const [err, setErr] = useState({} as Record<string, string>);
  const [confirm, setConfirm] = useState(false);
  const admin = can(s.currentUser, "admin");
  const crops = Array.from(new Set(s.deliveries.map((d) => d.crop)));

  function validate(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}; const p = Number(f.unitPrice);
    if (!f.crop.trim()) er.crop = "المحصول مطلوب";
    if (!f.grade.trim()) er.grade = "درجة الجودة مطلوبة";
    if (!(p > 0) || !decimals(f.unitPrice, 2)) er.unitPrice = "سعر موجب بخانتين عشريتين كحد أقصى";
    if (!isCurrency(f.currency)) er.currency = "اختر عملة (رمز ISO)";
    if (!isDate(f.effectiveFrom)) er.effectiveFrom = "تاريخ بصيغة YYYY-MM-DD";
    setErr(er); setConfirm(Object.keys(er).length === 0);
  }
  async function adopt() {
    if (await run("addPrice", { crop: f.crop.trim(), grade: f.grade.trim(), unitPrice: Number(f.unitPrice), currency: f.currency, effectiveFrom: f.effectiveFrom })) {
      setConfirm(false); setF({ ...f, unitPrice: "" });
    }
  }

  return (
    <div>
      <PageHead kicker="تعرفة معتمدة" title="الأسعار" sub="الأسعار لا تُعدّل ولا تُحذف. لتغيير سعر، اعتمد سعراً جديداً بتاريخ سريان لاحق. المستحق = الوزن المقبول × سعر الكغ." />
      <div className="grid gap-6 lg:grid-cols-3">
        {admin && (
          <Panel title="اعتماد سعر جديد">
            <form onSubmit={validate} className="space-y-3" noValidate>
              <Field id="p-crop" label="المحصول" error={err.crop}><input id="p-crop" list="pcrops" className={inputCls} value={f.crop} onChange={(e) => { setF({ ...f, crop: e.target.value }); setConfirm(false); }} data-testid="input-price-crop" /><datalist id="pcrops">{crops.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field id="p-grade" label="درجة الجودة" error={err.grade} hint="A / B / C"><input id="p-grade" className={inputCls} value={f.grade} onChange={(e) => { setF({ ...f, grade: e.target.value }); setConfirm(false); }} data-testid="input-price-grade" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="p-price" label="سعر الكغ" error={err.unitPrice}><input id="p-price" dir="ltr" inputMode="decimal" className={inputCls} value={f.unitPrice} onChange={(e) => { setF({ ...f, unitPrice: e.target.value }); setConfirm(false); }} data-testid="input-price-unit" /></Field>
                <Field id="p-cur" label="العملة" error={err.currency}><select id="p-cur" className={inputCls} value={f.currency} onChange={(e) => { setF({ ...f, currency: e.target.value }); setConfirm(false); }} data-testid="select-price-currency"><option value="">—</option>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
              </div>
              <Field id="p-from" label="ساري من" error={err.effectiveFrom}><input id="p-from" type="date" className={inputCls} value={f.effectiveFrom} onChange={(e) => { setF({ ...f, effectiveFrom: e.target.value }); setConfirm(false); }} data-testid="input-price-from" /></Field>
              {!confirm ? <Btn type="submit" className="w-full" data-testid="button-review-price"><Scale className="size-4" />مراجعة قبل الاعتماد</Btn> : (
                <div className="space-y-2 rounded-lg border border-primary/30 bg-accent/40 p-3 text-sm">
                  <p>أعتمد سعر <b>{f.crop}</b> درجة الجودة <b>{f.grade}</b> بـ <b className="num">{money(Number(f.unitPrice), f.currency)}</b> للكغ ساري من <span className="num">{f.effectiveFrom}</span>. لا يمكن التراجع.</p>
                  <div className="flex gap-2"><Btn type="button" onClick={adopt} disabled={pending} data-testid="button-adopt-price">تأكيد الاعتماد</Btn><Btn type="button" variant="ghost" onClick={() => setConfirm(false)}>تعديل</Btn></div>
                </div>)}
            </form>
          </Panel>
        )}
        <Panel title={`الأسعار المعتمدة (${s.prices.length})`} className={admin ? "lg:col-span-2" : "lg:col-span-3"}>
          {s.prices.length === 0 ? <Empty title="لا أسعار معتمدة" body={admin ? "لا توجد تعرفة افتراضية. اعتمد أول سعر لمحصول ودرجة جودة." : "بانتظار المدير لاعتماد أول سعر."} /> :
            <Table head={["المحصول", "درجة الجودة (A / B / C)", "سعر الكغ", "ساري من", "اعتمده"]}>
              {[...s.prices].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)).map((p) => (
                <tr key={p.id} data-testid={`row-price-${p.id}`}><td className="px-3 py-2.5 font-medium">{p.crop}</td><td className="px-3">{p.grade}</td>
                  <td className="num px-3">{money(p.unitPrice, p.currency)}</td><td className="num px-3">{p.effectiveFrom}</td><td className="px-3 text-xs text-muted-foreground">{p.approvedBy}<br />{dt(p.approvedAt)}</td></tr>))}
            </Table>}
        </Panel>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { Link, useSearch } from "wouter";
import { Download, Wallet } from "lucide-react";
import { useTrace, can, ledger, money, kg, accepted, today, decimals, isDate } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

export default function Payments() {
  const { state: s, run, pending } = useTrace();
  const search = new URLSearchParams(useSearch());
  const [growerId, setGrowerId] = useState(search.get("grower") ?? "");
  const [f, setF] = useState({ amount: "", currency: "", date: today(), method: "", reference: "" });
  const [err, setErr] = useState({} as Record<string, string>);
  const g = s.growers.find((x) => x.id === growerId);
  const led = g ? ledger(s, g.id) : [];
  const owed = led.filter((l) => l.balance > 0);
  const allowed = can(s.currentUser.role, "pay");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}; const a = Number(f.amount);
    const bal = led.find((l) => l.currency === f.currency)?.balance ?? 0;
    if (!f.currency) er.currency = "اختر العملة";
    if (!(a > 0) || !decimals(f.amount, 2)) er.amount = "مبلغ موجب بخانتين عشريتين كحد أقصى";
    else if (a > bal + 1e-9) er.amount = `يتجاوز الرصيد المستحق (${money(bal, f.currency)})`;
    if (!isDate(f.date)) er.date = "تاريخ بصيغة YYYY-MM-DD";
    if (!f.method.trim()) er.method = "طريقة الدفع مطلوبة";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("addPayment", { growerId, amount: a, currency: f.currency, date: f.date, method: f.method.trim(), reference: f.reference.trim() })) setF({ ...f, amount: "", reference: "" });
  }

  return (
    <div>
      <PageHead kicker="المحاسبة" title="المستحقات والدفعات" sub="كل عملة محسوبة منفصلة. الدفعات الجزئية مسموحة، ولا يتجاوز الدفع الرصيد المستحق." />
      <Panel className="mb-6">
        <Field id="pay-grower" label="المزارع">
          <select id="pay-grower" className={inputCls + " md:max-w-md"} value={growerId} onChange={(e) => setGrowerId(e.target.value)} data-testid="select-payment-grower">
            <option value="">— اختر مزارعاً —</option>{s.growers.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.village} — {ledger(s, x.id).map((l) => money(l.balance, l.currency)).join(" · ") || "لا مستحقات"}</option>)}
          </select></Field>
      </Panel>
      {!g ? <Empty title="اختر مزارعاً" body="يظهر هنا كشف الحساب التفصيلي: التوريدات المعتمدة، الدفعات، والرصيد لكل عملة." /> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Panel title={`كشف ${g.name}`} aside={<a href={`/api/growertrace/exports/statement/${g.id}`} download className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 px-3 py-1.5 text-xs font-medium text-primary hover:bg-accent" data-testid="link-download-statement"><Download className="size-3.5" />تنزيل CSV</a>}>
              {led.length === 0 ? <p className="text-sm text-muted-foreground">لا مستحقات بعد — تنشأ عند اعتماد توريدات هذا المزارع.</p> :
                <div className="grid gap-3 sm:grid-cols-2">{led.map((l) => (
                  <div key={l.currency} className="num rounded-lg bg-muted/60 p-4" data-testid={`ledger-${l.currency}`}>
                    <div className="font-display text-lg">{l.currency}</div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>مستحق<br /><b className="text-sm">{money(l.due, "")}</b></span><span>مدفوع<br /><b className="text-sm">{money(l.paid, "")}</b></span><span>الرصيد<br /><b className="text-sm text-primary">{money(l.balance, "")}</b></span></div>
                  </div>))}</div>}
            </Panel>
            <Panel title="التوريدات المعتمدة">
              {s.deliveries.filter((d) => d.growerId === g.id && d.status === "approved").length === 0 ? <p className="text-sm text-muted-foreground">لا شيء معتمد.</p> :
                <Table head={["الرقم", "التاريخ", "المحصول", "المقبول", "سعر الكغ", "المبلغ"]}>
                  {s.deliveries.filter((d) => d.growerId === g.id && d.status === "approved").map((d) => (
                    <tr key={d.id}><td className="num px-3 py-2"><Link href={`/deliveries/${d.id}`} className="text-primary hover:underline">{d.number}</Link></td><td className="num px-3">{d.date}</td><td className="px-3">{d.crop}</td>
                      <td className="num px-3">{kg(accepted(d))}</td><td className="num px-3">{money(d.unitPrice ?? 0, d.currency ?? "")}</td><td className="num px-3 font-medium">{money(d.amount ?? 0, d.currency ?? "")}</td></tr>))}
                </Table>}
            </Panel>
            <Panel title="الدفعات">
              {s.payments.filter((p) => p.growerId === g.id).length === 0 ? <p className="text-sm text-muted-foreground">لا دفعات بعد.</p> :
                <Table head={["التاريخ", "المبلغ", "الطريقة", "المرجع", "سجّلها"]}>
                  {s.payments.filter((p) => p.growerId === g.id).map((p) => (
                    <tr key={p.id} data-testid={`row-payment-${p.id}`}><td className="num px-3 py-2">{p.date}</td><td className="num px-3 font-medium">{money(p.amount, p.currency)}</td><td className="px-3">{p.method}</td><td className="px-3">{p.reference || "—"}</td><td className="px-3 text-xs text-muted-foreground">{p.actor}</td></tr>))}
                </Table>}
            </Panel>
          </div>
          {allowed && (
            <Panel title="تسجيل دفعة">
              {owed.length === 0 ? <p className="text-sm text-muted-foreground">لا رصيد مستحق لهذا المزارع.</p> :
              <form onSubmit={submit} className="space-y-3" noValidate>
                <Field id="pm-cur" label="العملة" error={err.currency}><select id="pm-cur" className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} data-testid="select-payment-currency"><option value="">—</option>{owed.map((l) => <option key={l.currency} value={l.currency}>{l.currency} (رصيد {money(l.balance, "")})</option>)}</select></Field>
                <Field id="pm-amt" label="المبلغ" error={err.amount}><input id="pm-amt" dir="ltr" inputMode="decimal" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="input-payment-amount" /></Field>
                <Field id="pm-date" label="التاريخ" error={err.date}><input id="pm-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-payment-date" /></Field>
                <Field id="pm-method" label="الطريقة" error={err.method}><input id="pm-method" list="methods" className={inputCls} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} data-testid="input-payment-method" /><datalist id="methods"><option value="نقداً" /><option value="تحويل بنكي" /><option value="شيك" /></datalist></Field>
                <Field id="pm-ref" label="المرجع (اختياري)"><input id="pm-ref" className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} data-testid="input-payment-reference" /></Field>
                <Btn type="submit" disabled={pending} className="w-full" data-testid="button-add-payment"><Wallet className="size-4" />تسجيل الدفعة</Btn>
              </form>}
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

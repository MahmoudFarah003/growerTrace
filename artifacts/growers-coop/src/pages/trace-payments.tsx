import { useState, type FormEvent } from "react";
import { Link, useSearch } from "wouter";
import { Download, Wallet, AlertTriangle } from "lucide-react";
import { useTrace, can, ledger, money, kg, accepted, today, decimals, isDate, isLegacy } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, Historical, Unknown, inputCls } from "@/components/trace-ui";

export default function Payments() {
  const { state: s, run, pending } = useTrace();
  const search = new URLSearchParams(useSearch());
  const [growerId, setGrowerId] = useState(search.get("grower") ?? "");
  const [f, setF] = useState({ amount: "", currency: "", date: today(), method: "", reference: "", season: "" });
  const [err, setErr] = useState({} as Record<string, string>);
  const [season, setSeason] = useState("all");
  const [dispute, setDispute] = useState("all");
  const g = s.growers.find((x) => x.id === growerId);
  const led = g ? ledger(s, g.id) : [];
  const owed = led.filter((l) => l.balance > 0);
  const allowed = can(s.currentUser, "finance");
  const current = s.payments.filter((p) => !isLegacy(p) && p.growerId === growerId);
  const legacyAll = s.payments.filter(isLegacy);
  const seasons = Array.from(new Set(s.payments.map((p) => p.season).filter((x): x is string => !!x))).sort();
  const hist = legacyAll.filter((p) => (!g || p.growerId === g.id) && (season === "all" || (season === "none" ? !p.season : p.season === season))
    && (dispute === "all" || (dispute === "yes" ? p.disputeFlag === true : dispute === "no" ? p.disputeFlag === false : p.disputeFlag == null)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}; const a = Number(f.amount);
    const bal = led.find((l) => l.currency === f.currency)?.balance ?? 0;
    if (!f.currency) er.currency = "اختر العملة";
    if (!(a > 0) || !decimals(f.amount, 2)) er.amount = "مبلغ موجب بخانتين عشريتين كحد أقصى";
    else if (a > bal + 1e-9) er.amount = `يتجاوز الرصيد المستحق (${money(bal, f.currency)})`;
    if (!isDate(f.date)) er.date = "تاريخ بصيغة YYYY-MM-DD";
    if (!f.method.trim()) er.method = "طريقة الدفع مطلوبة";
    if (!f.reference.trim()) er.reference = "المرجع مطلوب";
    if (!f.season.trim()) er.season = "الموسم مطلوب";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("addPayment", { growerId, amount: a, currency: f.currency, date: f.date, method: f.method.trim(), reference: f.reference.trim(), season: f.season.trim() })) setF({ ...f, amount: "", reference: "" });
  }
  const gName = (id: string) => s.growers.find((x) => x.id === id)?.name ?? "—";

  return (
    <div>
      <PageHead kicker="المحاسبة" title="المستحقات والدفعات" sub="الأرصدة محسوبة من التوريدات المعتمدة في سير العمل الحالي فقط، لكل عملة منفصلة. سجلات المواسم السابقة معروضة كما هي ولا تدخل في الأرصدة." />
      <Panel className="mb-6">
        <Field id="pay-grower" label="المزارع">
          <select id="pay-grower" className={inputCls + " md:max-w-md"} value={growerId} onChange={(e) => setGrowerId(e.target.value)} data-testid="select-payment-grower">
            <option value="">— اختر مزارعاً —</option>{s.growers.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.village} — {ledger(s, x.id).map((l) => money(l.balance, l.currency)).join(" · ") || "لا مستحقات حالية"}</option>)}
          </select></Field>
      </Panel>
      {!g ? <Empty title="اختر مزارعاً" body="يظهر هنا كشف الحساب الحالي: التوريدات المعتمدة، الدفعات، والرصيد لكل عملة." /> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Panel title={`كشف ${g.name} — سير العمل الحالي`} aside={can(s.currentUser, "export") && <a href={`/api/growertrace/exports/statement/${g.id}`} download className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 px-3 py-1.5 text-xs font-medium text-primary hover:bg-accent" data-testid="link-download-statement"><Download className="size-3.5" />تنزيل CSV</a>}>
              {led.length === 0 ? <p className="text-sm text-muted-foreground">لا مستحقات حالية — تنشأ عند اعتماد توريدات جديدة لهذا المزارع.</p> :
                <div className="grid gap-3 sm:grid-cols-2">{led.map((l) => (
                  <div key={l.currency} className="num rounded-lg bg-muted/60 p-4" data-testid={`ledger-${l.currency}`}>
                    <div className="font-display text-lg">{l.currency}</div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><span>مستحق<br /><b className="text-sm">{money(l.due, "")}</b></span><span>مدفوع<br /><b className="text-sm">{money(l.paid, "")}</b></span><span>الرصيد<br /><b className="text-sm text-primary">{money(l.balance, "")}</b></span></div>
                  </div>))}</div>}
            </Panel>
            <Panel title="التوريدات المعتمدة (الحالية)">
              {s.deliveries.filter((d) => !isLegacy(d) && d.growerId === g.id && d.status === "approved").length === 0 ? <p className="text-sm text-muted-foreground">لا شيء معتمد.</p> :
                <Table head={["الرقم", "التاريخ", "المحصول", "المقبول", "سعر الكغ", "المبلغ"]}>
                  {s.deliveries.filter((d) => !isLegacy(d) && d.growerId === g.id && d.status === "approved").map((d) => (
                    <tr key={d.id}><td className="num px-3 py-2"><Link href={`/deliveries/${d.id}`} className="text-primary hover:underline">{d.number}</Link></td><td className="num px-3">{d.date}</td><td className="px-3">{d.crop}</td>
                      <td className="num px-3">{kg(accepted(d))}</td><td className="num px-3">{d.unitPrice != null ? money(d.unitPrice, d.currency ?? "") : "—"}</td><td className="num px-3 font-medium">{d.amount != null ? money(d.amount, d.currency ?? "") : "—"}</td></tr>))}
                </Table>}
            </Panel>
            <Panel title="الدفعات (الحالية)">
              {current.length === 0 ? <p className="text-sm text-muted-foreground">لا دفعات بعد.</p> :
                <Table head={["التاريخ", "الموسم", "المبلغ", "الطريقة", "المرجع", "سجّلها"]}>
                  {current.map((p) => (
                    <tr key={p.id} data-testid={`row-payment-${p.id}`}><td className="num px-3 py-2">{p.date}</td><td className="px-3">{p.season || "—"}</td><td className="num px-3 font-medium">{money(p.amount, p.currency)}</td><td className="px-3">{p.method}</td><td className="px-3">{p.reference || "—"}</td><td className="px-3 text-xs text-muted-foreground">{p.actor}</td></tr>))}
                </Table>}
            </Panel>
          </div>
          {allowed && (
            <Panel title="تسجيل دفعة">
              {owed.length === 0 ? <p className="text-sm text-muted-foreground">لا رصيد مستحق حالي لهذا المزارع.</p> :
              <form onSubmit={submit} className="space-y-3" noValidate>
                <Field id="pm-cur" label="العملة" error={err.currency}><select id="pm-cur" className={inputCls} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} data-testid="select-payment-currency"><option value="">—</option>{owed.map((l) => <option key={l.currency} value={l.currency}>{l.currency} (رصيد {money(l.balance, "")})</option>)}</select></Field>
                <Field id="pm-amt" label="المبلغ" error={err.amount}><input id="pm-amt" dir="ltr" inputMode="decimal" className={inputCls} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="input-payment-amount" /></Field>
                <Field id="pm-season" label="الموسم" error={err.season} hint="مثال: 2025"><input id="pm-season" list="seasons" className={inputCls} value={f.season} onChange={(e) => setF({ ...f, season: e.target.value })} data-testid="input-payment-season" /><datalist id="seasons">{seasons.map((x) => <option key={x} value={x} />)}</datalist></Field>
                <Field id="pm-date" label="التاريخ" error={err.date}><input id="pm-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-payment-date" /></Field>
                <Field id="pm-method" label="الطريقة" error={err.method}><input id="pm-method" list="methods" className={inputCls} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} data-testid="input-payment-method" /><datalist id="methods"><option value="نقداً" /><option value="تحويل بنكي" /><option value="شيك" /></datalist></Field>
                <Field id="pm-ref" label="المرجع" error={err.reference}><input id="pm-ref" className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} data-testid="input-payment-reference" /></Field>
                <Btn type="submit" disabled={pending} className="w-full" data-testid="button-add-payment"><Wallet className="size-4" />تسجيل الدفعة</Btn>
              </form>}
            </Panel>
          )}
        </div>
      )}

      <Panel title={`سجلات المواسم السابقة${g ? ` — ${g.name}` : " — كل المزارعين"} (${hist.length})`} className="mt-6"
        aside={<div className="flex gap-2">
          <select aria-label="الموسم" className={inputCls + " h-9 w-32"} value={season} onChange={(e) => setSeason(e.target.value)} data-testid="select-filter-season"><option value="all">كل المواسم</option><option value="none">موسم غير معروف</option>{seasons.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          <select aria-label="النزاع" className={inputCls + " h-9 w-32"} value={dispute} onChange={(e) => setDispute(e.target.value)} data-testid="select-filter-dispute"><option value="all">كل الحالات</option><option value="yes">متنازع عليه</option><option value="no">بلا نزاع</option><option value="unknown">نزاع غير معروف</option></select>
        </div>}>
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-[hsl(36_60%_94%)] p-3 text-xs text-[hsl(30_60%_28%)]"><AlertTriangle className="mt-0.5 size-4 shrink-0" />معروضة كما سُجّلت في الجداول القديمة. غير مُسوّاة مع المستحقات الحالية ولا تدخل في أي رصيد أو مجموع. السجل غير المؤكد دفعه لا يُعتبر مدفوعاً.</p>
        {legacyAll.length === 0 ? <p className="text-sm text-muted-foreground">لا سجلات تاريخية.</p> : hist.length === 0 ? <p className="text-sm text-muted-foreground">لا سجلات مطابقة للتصفية.</p> :
          <Table head={["المزارع", "الموسم", "المبلغ المسجّل", "تاريخ الدفع", "حالة الدفع", "النزاع", "الطريقة / المرجع"]}>
            {hist.map((p) => (
              <tr key={p.id} data-testid={`row-legacy-payment-${p.id}`}>
                <td className="px-3 py-2.5"><div className="font-medium">{gName(p.growerId)}</div><Historical className="mt-1" /></td>
                <td className="px-3">{p.season || <Unknown />}</td>
                <td className="num px-3 font-medium">{p.recordedAmount != null ? money(p.recordedAmount, p.currency || "") : <Unknown />}</td>
                <td className="num px-3">{p.date || <Unknown />}</td>
                <td className="px-3 text-xs">{p.paidConfirmed === true ? "مؤكد الدفع" : p.date ? "تاريخ دفع مسجل — غير مطابق للمستحقات الحالية" : "لا يوجد تاريخ دفع مسجل"}</td>
                <td className="px-3 text-xs">{p.disputeFlag === true ? <span className="text-destructive">متنازع{p.disputeNotes ? ` — ${p.disputeNotes}` : ""}</span> : p.disputeFlag === false ? "لا" : <Unknown />}{p.disputeFlag !== true && p.disputeNotes ? <div className="text-muted-foreground">{p.disputeNotes}</div> : null}</td>
                <td className="px-3 text-xs">{p.method || "—"} · {p.reference || "—"}</td>
              </tr>))}
          </Table>}
      </Panel>
    </div>
  );
}

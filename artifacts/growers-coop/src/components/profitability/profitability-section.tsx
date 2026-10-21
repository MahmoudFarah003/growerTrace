import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useGetProfitabilityReport, getGetProfitabilityReportQueryKey, type CoopCost, type ProfitabilityShipment, type ShipmentSale } from "@workspace/api-client-react";
import { Coins, RefreshCw, AlertTriangle, History, Plus, Pencil, Lock } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { dt } from "@/lib/trace";
import { Btn } from "@/components/trace-ui";
import { fmtMoney, groupDecimal, ilsText, isNegative, kgText, UNRECORDED } from "@/lib/profitability-format";
import { SaleDialog } from "./sale-dialog";
import { CostDialog } from "./cost-dialog";

const nf = new Intl.NumberFormat("ar-EG");
const NO_SALE = "لم يُدخل سعر البيع";
const WARNING = "المبالغ المدفوعة للمزارعين تغطي كل التسليمات، بينما المبيعات المدخلة تغطي الشحنات المسجلة فقط. الرقم أولي حتى يتم بيع كامل المحصول.";

function Tot({ label, value, help, testid, tone }: { label: string; value: ReactNode; help: string; testid: string; tone?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="text-base font-semibold">{label}</div>
      <div className={`num mt-2 text-3xl font-bold tabular-nums md:text-4xl ${tone ?? ""}`} dir="ltr" style={{ textAlign: "right" }} data-testid={testid}>{value}</div>
      <p className="mt-2 text-sm text-muted-foreground">{help}</p>
    </div>
  );
}

export function SaleFigure({ sale }: { sale: ShipmentSale }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2" data-testid={`sale-figure-${sale.shipmentId}`}>
      <span className="num font-semibold" dir="ltr">{groupDecimal(sale.saleAmount)} {sale.currency}</span>
      <span className="num text-sm text-muted-foreground" dir="ltr">× {sale.exchangeRateToIls}</span>
      <span className="num font-bold" dir="ltr">= {ilsText(sale.saleValueIls)}</span>
    </span>
  );
}

const Unrec = () => <span className="text-muted-foreground">{UNRECORDED}</span>;

export function ProfitabilitySection() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const q = useGetProfitabilityReport({ query: { queryKey: getGetProfitabilityReportQueryKey(), refetchInterval: 30000, refetchOnWindowFocus: true, staleTime: 15000 } });
  const r = q.data;
  const [saleFor, setSaleFor] = useState<ProfitabilityShipment | null>(null);
  const [costEdit, setCostEdit] = useState<CoopCost | null>(null);
  const [costOpen, setCostOpen] = useState(false);
  const unsold = r?.shipments.filter((s) => !s.sale) ?? [];
  const firstUnsold = unsold[0] ?? null;

  return (
    <section className="space-y-5" aria-labelledby="profitability-title" data-testid="section-profitability">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="profitability-title" className="flex items-center gap-2 text-2xl font-bold"><Coins className="size-6 text-primary" />ملخص الربحية</h2>
          <p className="mt-1 text-base text-muted-foreground" data-testid="text-profitability-scope">يشمل كل البيانات المسجلة للتعاونية، وليس الموسم المعروض أعلاه. المبيعات والتكاليف غير مرتبطة بموسم.</p>
        </div>
        <Link href="/audit" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-primary/25 px-4 text-base font-medium text-primary hover:bg-accent" data-testid="link-profitability-audit">
          <History className="size-5" />سجل التعديلات
        </Link>
      </div>

      {q.isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-card p-6 text-center" data-testid="status-profitability-error">
          <div className="text-lg font-bold">تعذّر تحميل ملخص الربحية</div>
          <button onClick={() => void q.refetch()} disabled={q.isFetching} data-testid="button-retry-profitability" className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground disabled:opacity-60">
            <RefreshCw className={q.isFetching ? "size-5 animate-spin" : "size-5"} />إعادة المحاولة
          </button>
        </div>
      ) : !r ? <div className="h-48 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="جارٍ التحميل" /> : <>
        {r.warnings.length > 0 && <ul className="space-y-2" data-testid="list-profitability-warnings">
          {r.warnings.map((w, i) => <li key={i} className="flex items-start gap-2 rounded-xl bg-[hsl(36_70%_94%)] p-3 text-base text-[hsl(28_70%_26%)]"><AlertTriangle className="mt-1 size-4 shrink-0" />{w}</li>)}
        </ul>}

        {r.salesCount === 0 ? (
          <div className="rounded-2xl border border-dashed border-primary/30 bg-card p-6 text-center md:p-8" data-testid="state-profitability-empty">
            <div className="text-xl font-bold">لم تُدخل أي مبيعات بعد</div>
            <p className="mx-auto mt-2 max-w-xl text-base text-muted-foreground">لا يمكن حساب الفائض قبل إدخال سعر بيع لشحنة واحدة على الأقل. لا تُعرض أرقام مبيعات أو ربح مفترضة.</p>
            {isAdmin ? (
              firstUnsold ? <Btn className="mt-5 min-h-12 px-6 text-base" onClick={() => setSaleFor(firstUnsold)} data-testid="button-enter-sale-empty">أدخل سعر البيع</Btn>
                : <p className="mt-4 text-base text-muted-foreground">لا توجد شحنات مسجلة لإدخال سعر بيعها.</p>
            ) : <p className="mx-auto mt-4 flex max-w-md items-start justify-center gap-2 text-base text-muted-foreground" data-testid="text-sale-manager-only"><Lock className="mt-1 size-4 shrink-0" />يُدخل مدير التعاونية أسعار البيع. ستظهر الأرقام هنا بعد إدخالها.</p>}
          </div>
        ) : <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Tot label="المبيعات المدخلة (شيكل)" testid="value-sales-ils" value={ilsText(r.totals.salesIls)} help={`مجموع ${nf.format(r.salesCount)} شحنات أُدخل سعر بيعها فقط، بعد التحويل بسعر الصرف المدخل.`} />
            <Tot label="إجمالي الدفعات الرسمية للمزارعين" testid="value-grower-payments-ils" value={ilsText(r.totals.growerPaymentsIls)} help="كل المبالغ الرسمية المستحقة للمزارعين، المدفوعة وغير المدفوعة. ليست المبالغ النقدية المدفوعة فعلاً فقط." />
            <Tot label="التكاليف المدخلة" testid="value-costs-ils" value={r.costCount === 0 ? "لا تكاليف مدخلة" : ilsText(r.totals.costsIls)} help={r.costCount === 0 ? "لم تُسجل أي تكلفة بعد." : `مجموع ${nf.format(r.costCount)} تكاليف مسجلة.`} />
            <Tot label="الفائض" testid="value-surplus-ils" tone={isNegative(r.totals.surplusIls) ? "text-destructive" : undefined} value={ilsText(r.totals.surplusIls)}
              help={r.totals.surplusIls == null ? "لا يمكن حسابه لنقص بيانات." : isNegative(r.totals.surplusIls) ? "الفائض سالب: المدفوعات والتكاليف أكبر من المبيعات المدخلة حتى الآن." : "المبيعات المدخلة ناقص الدفعات الرسمية والتكاليف."} />
          </div>
        </>}

        <div role="note" className="rounded-xl border-s-4 border-[hsl(28_70%_45%)] bg-[hsl(36_70%_94%)] p-4 text-base text-[hsl(28_70%_24%)]" data-testid="text-profitability-warning">
          <p className="font-semibold">{WARNING}</p>
          <p className="mt-1 text-sm">«المبالغ المدفوعة للمزارعين» هنا تعني كل الدفعات الرسمية المستحقة، بما فيها غير المدفوعة بعد.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2" data-testid="weights-compare">
          <div className="rounded-2xl border bg-card p-4"><div className="text-sm text-muted-foreground">الوزن المسجل في الشحنات</div><div className="num mt-1 text-2xl font-bold" data-testid="value-shipped-weight">{kgText(r.totals.shippedWeightKg)}</div></div>
          <div className="rounded-2xl border bg-card p-4"><div className="text-sm text-muted-foreground">الوزن المحتسب في الدفعات</div><div className="num mt-1 text-2xl font-bold" data-testid="value-payment-weight">{kgText(r.totals.paymentWeightKg)}</div></div>
        </div>

        <section className="rounded-2xl border bg-card p-5 md:p-6">
          <h3 className="text-lg font-bold">الشحنات المسجلة <span className="num text-muted-foreground">({nf.format(r.shipmentCount)})</span></h3>
          {r.shipments.length === 0 ? <p className="mt-3 text-base text-muted-foreground">لا توجد شحنات مسجلة.</p> :
            <table className="mt-3 block w-full text-start md:table">
              <thead className="hidden text-start text-sm text-muted-foreground md:table-header-group"><tr>
                <th className="p-2 text-start">الشحنة</th><th className="p-2 text-start">الوزن المسجل</th>
                <th className="p-2 text-start">حالة البيع والتحويل إلى الشيكل</th>
                {isAdmin && <th className="p-2 text-start">الإجراء</th>}
              </tr></thead>
              <tbody className="block divide-y md:table-row-group">{r.shipments.map((s) => (
              <tr key={s.shipmentId} className="block py-3 md:table-row" data-testid={`row-profit-shipment-${s.shipmentId}`}>
                <td className="block min-w-0 space-y-1 p-2 align-top md:table-cell">
                  <div className="text-base font-semibold">شحنة <span className="num">#{s.shipmentId}</span> · {s.shipDate ? <span className="num">{s.shipDate}</span> : <Unrec />} · {s.destinationCountry ?? <Unrec />}</div>
                </td>
                <td className="block p-2 align-top md:table-cell"><span className="text-sm text-muted-foreground md:hidden">الوزن المسجل: </span><span className="num">{kgText(s.weightKg)}</span></td>
                <td className="block space-y-1 p-2 align-top md:table-cell">
                  <div className="text-base">{s.sale ? <><span className="me-2 rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">سعر البيع مُدخل</span><SaleFigure sale={s.sale} /></>
                    : <span className="font-medium text-[hsl(28_70%_32%)]" data-testid={`text-no-sale-${s.shipmentId}`}>{NO_SALE}</span>}</div>
                  {s.sale && <div className="text-xs text-muted-foreground">أُدخل في <span className="num">{dt(s.sale.enteredAt)}</span>{s.sale.updatedAt && <> · آخر تعديل <span className="num">{dt(s.sale.updatedAt)}</span></>}{s.sale.notes && <> · {s.sale.notes}</>}</div>}
                </td>
                {isAdmin && <td className="block p-2 align-top md:table-cell"><Btn variant={s.sale ? "ghost" : "primary"} className="min-h-12 px-4 text-base" onClick={() => setSaleFor(s)} data-testid={`button-sale-${s.shipmentId}`}>
                  {s.sale ? <><Pencil className="size-4" />تعديل سعر البيع</> : "أدخل سعر البيع"}
                </Btn></td>}
              </tr>))}</tbody></table>}
          <p className="mt-2 text-sm text-muted-foreground">الشحنات التي {NO_SALE} مستبعدة من مجموع المبيعات.</p>
        </section>

        <section className="rounded-2xl border bg-card p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-bold">التكاليف <span className="num text-muted-foreground">({nf.format(r.costCount)})</span></h3>
            {isAdmin && <Btn className="min-h-12 px-4 text-base" onClick={() => { setCostEdit(null); setCostOpen(true); }} data-testid="button-add-cost"><Plus className="size-5" />إضافة تكلفة</Btn>}
          </div>
          {r.costs.length === 0 ? <p className="mt-3 text-base text-muted-foreground" data-testid="text-no-costs">لا تكاليف مدخلة.</p> :
            <ul className="mt-3 divide-y">{r.costs.map((c) => (
              <li key={c.costId} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`row-cost-${c.costId}`}>
                <div className="min-w-0 space-y-1">
                  <div className="text-base font-semibold">{c.description}</div>
                  <div className="text-sm text-muted-foreground"><span className="num">{c.costDate}</span> · {c.shipmentId != null ? <>شحنة <span className="num">#{c.shipmentId}</span></> : "تكلفة عامة"}</div>
                  {c.notes && <p className="text-sm">{c.notes}</p>}
                  <div className="text-xs text-muted-foreground">أُدخلت في <span className="num">{dt(c.enteredAt)}</span>{c.updatedAt && <> · آخر تعديل <span className="num">{dt(c.updatedAt)}</span></>}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="num text-lg font-bold" dir="ltr">{fmtMoney(c.amountIls)} ₪</span>
                  {isAdmin && <Btn variant="ghost" className="min-h-12 px-4 text-base" onClick={() => { setCostEdit(c); setCostOpen(true); }} data-testid={`button-edit-cost-${c.costId}`}><Pencil className="size-4" />تعديل</Btn>}
                </div>
              </li>))}</ul>}
        </section>

        {isAdmin && <>
          <SaleDialog shipment={saleFor} open={saleFor !== null} onClose={() => setSaleFor(null)} />
          <CostDialog cost={costEdit} shipments={r.shipments} open={costOpen} onClose={() => { setCostOpen(false); setCostEdit(null); }} />
        </>}
      </>}
    </section>
  );
}

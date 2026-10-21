import { useMemo, type ReactNode } from "react";
import { useGetCooperativeDashboard, getGetCooperativeDashboardQueryKey, type CooperativeDashboard } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Clock, Scale, Ship, ClipboardCheck, RefreshCw, AlertTriangle, Lock, ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/trace";
import { DailyDeliveriesChart, buildDays, dayFullFormat } from "@/components/daily-deliveries-chart";
import { GradeDisplay, GradeHelper } from "@/components/trace-ui";
import { ProfitabilitySection } from "@/components/profitability/profitability-section";

const nf = new Intl.NumberFormat("ar-EG");
const nf1 = new Intl.NumberFormat("ar-EG", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pctFmt = (complete: number, total: number) => {
  if (!total) return null;
  if (complete >= total) return "100";
  const v = Math.min(Math.floor((complete / total) * 1000) / 10, 99.9);
  return nf1.format(v);
};

function Card({ icon: Icon, title, children, i }: { icon: typeof Clock; title: string; children: ReactNode; i: number }) {
  return (
    <section className="rise flex flex-col rounded-2xl border bg-card p-6" style={{ animationDelay: `${i * 70}ms` }}>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Icon className="size-6 text-primary" />{title}</h2>
      <div className="mt-4 flex-1">{children}</div>
    </section>
  );
}
const Big = ({ children, testid }: { children: ReactNode; testid: string }) => <div className="num text-5xl font-bold tabular-nums" data-testid={testid}>{children}</div>;
const Sub = ({ children }: { children: ReactNode }) => <p className="mt-2 text-base text-muted-foreground">{children}</p>;
const Ph = () => <div className="h-12 w-28 animate-pulse rounded-lg bg-muted" aria-busy="true" aria-label="جارٍ التحميل" />;

function Restricted({ text }: { text: string }) {
  return <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-4 text-base text-muted-foreground"><Lock className="mt-1 size-4 shrink-0" />{text}</p>;
}
function Attn({ title, count, children }: { title: string; count: number | null; children: ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5 md:p-6">
      <h3 className="mb-3 flex items-center gap-2 text-lg font-bold">{title}{count != null && <span className="num rounded-full bg-[hsl(36_70%_90%)] px-2.5 text-sm text-[hsl(28_70%_28%)]">{nf.format(count)}</span>}</h3>
      {children}
    </section>
  );
}
const Item = ({ href, children, testid }: { href: string; children: ReactNode; testid: string }) => (
  <li><Link href={href} data-testid={testid} className="group flex items-start justify-between gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-primary/30 hover:bg-accent/40">
    <div className="min-w-0 flex-1">{children}</div><ArrowLeft className="mt-1 size-5 shrink-0 opacity-40 transition-transform group-hover:-translate-x-1" />
  </Link></li>
);

function Cards({ d }: { d: CooperativeDashboard | undefined }) {
  const cert = d?.certificationShipments ?? [];
  const certReady = cert.filter((s) => s.ready).length;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card i={0} icon={Clock} title="متوسط مدة الدفع">
        {d ? <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <Big testid="value-avg-payment-days">{d.averagePaymentDays == null ? <span className="text-3xl text-muted-foreground">غير متاح</span> : <>{nf1.format(d.averagePaymentDays)} <span className="text-2xl font-semibold">يوم</span></>}</Big>
            <div className="pb-1 text-base"><span className="num text-2xl font-bold">{nf.format(d.unpaidCount)}</span> غير مدفوعة</div>
          </div>
          <Sub>من آخر تسليم للمزارع حتى تاريخ الدفع، محسوب على <span className="num">{nf.format(d.paidIncludedCount)}</span> دفعات مدفوعة.</Sub>
          {d.averagePaymentDays == null && <Sub>لا توجد دفعات مدفوعة بتواريخ كافية لحساب المتوسط.</Sub>}
          {d.paidMissingDeliveryCount > 0 && <p className="mt-2 text-sm text-[hsl(28_70%_32%)]">استُبعدت <span className="num">{nf.format(d.paidMissingDeliveryCount)}</span> دفعات مدفوعة لعدم وجود تاريخ تسليم لها.</p>}
        </> : <Ph />}
      </Card>
      <Card i={1} icon={Scale} title="الدفعات المتنازع عليها">
        {d ? <><Big testid="value-disputes">{nf.format(d.disputeCount)}</Big><Sub>من أصل <span className="num">{nf.format(d.totalPayments)}</span> دفعات</Sub></> : <Ph />}
      </Card>
      <Card i={2} icon={Ship} title="الشحنات المكتملة">
        {d ? <>
          <Big testid="value-complete-shipments">{nf.format(d.completeShipments)}</Big>
          <Sub>من <span className="num">{nf.format(d.totalShipments)}</span> شحنات</Sub>
          {cert.length > 0 && <div className="mt-3 rounded-xl bg-[hsl(36_70%_94%)] p-3 text-base text-[hsl(28_70%_26%)]">
            تتطلب شهادة: <span className="num font-bold">{nf.format(cert.length)}</span> شحنات — جاهزة <span className="num font-bold">{nf.format(certReady)}</span>، غير مكتملة <span className="num font-bold">{nf.format(cert.length - certReady)}</span>
          </div>}
        </> : <Ph />}
      </Card>
      <Card i={3} icon={ClipboardCheck} title="اكتمال سجلات التسليم">
        {d ? <>
          <Big testid="value-delivery-completeness">{(() => { const p = pctFmt(d.completeDeliveries, d.totalDeliveries); return p == null ? <span className="text-3xl text-muted-foreground">لا تسليمات</span> : <>{p}٪</>; })()}</Big>
          <Sub><span className="num">{nf.format(d.completeDeliveries)}</span> مكتملة من <span className="num">{nf.format(d.totalDeliveries)}</span> تسليمات</Sub>
        </> : <Ph />}
      </Card>
    </div>
  );
}

export default function Overview() {
  const { user } = useAuth();
  const canFinance = can(user, "finance");
  const canShipping = can(user, "shipping");
  const q = useGetCooperativeDashboard({ query: { queryKey: getGetCooperativeDashboardQueryKey(), refetchInterval: 30000, refetchOnWindowFocus: true } });
  const d = q.data;
  const days = useMemo(() => d ? buildDays(d.dailyDeliveries, d.dateFrom, d.dateTo) : [], [d]);
  const total = days.reduce((a, x) => a + x.count, 0);
  const certPending = (d?.certificationShipments ?? []).filter((s) => !s.ready);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="rise">
        <h1 className="text-3xl font-bold md:text-4xl">لوحة المتابعة</h1>
        {d ? <p className="mt-2 text-lg text-muted-foreground" data-testid="text-season">
          الموسم: <span className="font-semibold text-foreground">{d.season ?? "غير محدد"}</span>
          {(d.dateFrom || d.dateTo) && <> · <span className="num">{d.dateFrom ?? "؟"}</span> إلى <span className="num">{d.dateTo ?? "؟"}</span></>}
        </p> : !q.isError && <div className="mt-3 h-6 w-64 animate-pulse rounded bg-muted" />}
      </header>

      {q.isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-card p-8 text-center" data-testid="status-dashboard-error">
          <div className="text-xl font-bold">تعذّر تحميل لوحة المتابعة</div>
          <p className="mt-2 text-base text-muted-foreground">تحقق من الاتصال ثم حاول مرة أخرى.</p>
          <button onClick={() => void q.refetch()} disabled={q.isFetching} data-testid="button-retry-dashboard" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground disabled:opacity-60">
            <RefreshCw className={q.isFetching ? "size-5 animate-spin" : "size-5"} />إعادة المحاولة
          </button>
        </div>
      ) : <>
        <div>
          <Cards d={d} />
          <p className="mt-3 text-base text-muted-foreground" data-testid="text-current-data-note">المؤشرات محسوبة من البيانات الحالية</p>
        </div>

        <section className="rounded-2xl border bg-card p-5 md:p-6">
          <h2 className="text-xl font-bold">التسليمات اليومية</h2>
          <p className="mt-1 text-base text-muted-foreground">عدد التسليمات في كل يوم خلال فترة الموسم، بما فيها الأيام التي لم تُسجَّل فيها تسليمات.</p>
          <div className="mt-4">
            {!d ? <div className="h-64 animate-pulse rounded-xl bg-muted" aria-busy="true" aria-label="جارٍ التحميل" />
              : days.length === 0 ? <p className="rounded-xl bg-muted/60 p-6 text-center text-base text-muted-foreground">لا توجد فترة تسليمات مسجلة لعرضها.</p>
              : <>
                <DailyDeliveriesChart days={days} />
                <details className="mt-3 text-base">
                  <summary className="cursor-pointer font-medium text-primary">عرض الأرقام كجدول (<span className="num">{nf.format(total)}</span> تسليمات في <span className="num">{nf.format(days.length)}</span> يوماً)</summary>
                  <div className="mt-2 max-h-80 overflow-auto rounded-xl border">
                    <table className="w-full text-sm"><caption className="sr-only">التسليمات اليومية</caption>
                      <thead className="sticky top-0 bg-muted"><tr><th className="px-3 py-2 text-start">اليوم</th><th className="px-3 py-2 text-start">عدد التسليمات</th></tr></thead>
                      <tbody>{days.map((x) => <tr key={x.t} className="border-t"><td className="px-3 py-1.5">{dayFullFormat.format(x.t)}</td><td className="num px-3 py-1.5">{nf.format(x.count)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </details>
              </>}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold"><AlertTriangle className="size-6 text-[hsl(28_70%_40%)]" />تحتاج انتباه</h2>
          {!d ? <div className="h-32 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="جارٍ التحميل" /> : <>
            <Attn title="تسليمات بسجلات غير مكتملة" count={d.incompleteDeliveries.length}>
              {d.incompleteDeliveries.some(x => x.reasons.includes("درجة الجودة غير مصنّفة")) && <GradeHelper />}
              {d.incompleteDeliveries.length === 0 ? <p className="text-base text-muted-foreground">جميع سجلات التسليم مكتملة.</p> :
                <ul className="space-y-1">{d.incompleteDeliveries.map((x) => (
                  <Item key={x.id} testid={`link-incomplete-${x.id}`} href={canFinance && x.growerId != null ? `/payments/${x.growerId}?delivery=${x.id}#delivery-${x.id}` : `/deliveries/${x.id}/receipt`}>
                    <div className="text-base font-semibold">تسليم <span className="num">#{x.id}</span> · {x.growerName ?? "مزارع غير معروف"}</div>
                    {x.reasons.length > 0 && <ul className="mt-1 list-inside list-disc text-sm text-[hsl(30_70%_28%)]">{x.reasons.map((r, i) => <li key={i}>{r === "درجة الجودة غير مصنّفة" ? <>درجة الجودة: <GradeDisplay grade={null} /></> : r}</li>)}</ul>}
                    {x.notes && <p className="mt-1 text-sm text-muted-foreground">{x.notes}</p>}
                  </Item>))}</ul>}
            </Attn>
            <Attn title="دفعات متنازع عليها" count={canFinance ? d.disputedPayments.length : null}>
              {!canFinance ? <Restricted text={`يوجد ${nf.format(d.disputeCount)} دفعات متنازع عليها. تفاصيلها متاحة لأصحاب صلاحية المالية فقط.`} />
                : d.disputedPayments.length === 0 ? <p className="text-base text-muted-foreground">لا توجد دفعات متنازع عليها.</p> :
                <ul className="space-y-1">{d.disputedPayments.map((x) => (
                  <Item key={x.id} testid={`link-dispute-${x.id}`} href={`/payments/${x.growerId}`}>
                    <div className="text-base font-semibold">{x.growerName} · دفعة <span className="num">#{x.id}</span></div>
                    {x.notes && <p className="mt-1 text-sm text-muted-foreground">{x.notes}</p>}
                  </Item>))}</ul>}
            </Attn>
            <Attn title="شحنات تتطلب شهادة وسجلاتها غير مكتملة" count={canShipping ? certPending.length : null}>
              {!canShipping ? <Restricted text="تفاصيل الشحنات التي تتطلب شهادة متاحة لأصحاب صلاحية الشحن فقط." />
                : certPending.length === 0 ? <p className="text-base text-muted-foreground">لا توجد شحنات تتطلب شهادة بسجلات غير مكتملة.</p> :
                <ul className="space-y-1">{certPending.map((x) => (
                  <Item key={x.id} testid={`link-cert-shipment-${x.id}`} href={`/shipments?shipment=${x.id}`}>
                    <div className="text-base font-semibold">شحنة <span className="num">#{x.id}</span> · {x.buyerName ?? "مشترٍ غير مسجل"}</div>
                    <p className="mt-1 text-sm text-muted-foreground"><span className="num">{nf.format(x.completeCount)}</span> من <span className="num">{nf.format(x.deliveryCount)}</span> تسليمات مكتملة</p>
                  </Item>))}</ul>}
            </Attn>
          </>}
        </section>
      </>}

      <ProfitabilitySection />
    </div>
  );
}

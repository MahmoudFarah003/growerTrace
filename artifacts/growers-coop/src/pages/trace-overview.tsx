import { useGetTraceSummary, getGetTraceSummaryQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Users, Truck, Ship, RefreshCw, ArrowLeft } from "lucide-react";

const fmt = new Intl.NumberFormat("ar-EG");

const cards = [
  { key: "growers", label: "المزارعون", icon: Users, href: "/growers" },
  { key: "deliveries", label: "التسليمات", icon: Truck, href: "/deliveries" },
  { key: "shipments", label: "الشحنات", icon: Ship, href: "/shipments" },
] as const;

export default function Overview() {
  const q = useGetTraceSummary({ query: { queryKey: getGetTraceSummaryQueryKey(), refetchInterval: 30000 } });
  return (
    <div className="mx-auto max-w-4xl">
      <header className="rise mb-8">
        <h1 className="text-3xl font-bold md:text-4xl">لوحة المتابعة</h1>
        <p className="mt-2 text-base text-muted-foreground">الأعداد الكلية في سجلات التعاونية، بما فيها السجلات القديمة.</p>
      </header>
      {q.isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-card p-8 text-center" data-testid="status-summary-error">
          <div className="text-xl font-bold">تعذر تحميل الأعداد</div>
          <p className="mt-2 text-base text-muted-foreground">تحقق من الاتصال ثم حاول مرة أخرى.</p>
          <button onClick={() => void q.refetch()} disabled={q.isFetching} data-testid="button-retry-summary" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground disabled:opacity-60">
            <RefreshCw className={q.isFetching ? "size-5 animate-spin" : "size-5"} />إعادة المحاولة
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {cards.map((c, i) => (
            <Link key={c.key} href={c.href} data-testid={`card-${c.key}`} className="rise group flex flex-col rounded-2xl border bg-card p-6 transition-colors hover:border-primary/40" style={{ animationDelay: `${i * 70}ms` }}>
              <span className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-2 text-lg font-semibold text-foreground"><c.icon className="size-6 text-primary" />{c.label}</span>
                <ArrowLeft className="size-5 opacity-40 transition-transform group-hover:-translate-x-1" />
              </span>
              {q.data ? (
                <span className="num mt-6 text-5xl font-bold tabular-nums" data-testid={`count-${c.key}`}>{fmt.format(q.data[c.key])}</span>
              ) : (
                <span className="mt-6 h-12 w-24 animate-pulse rounded-lg bg-muted" aria-busy="true" aria-label="جارٍ التحميل" />
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

import { Link } from "wouter";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { useCollection, fmt, money, date } from "@/lib/store";
import { StatusPill } from "@/components/resource-page";
import { saleStatus } from "@/pages/resources";

export default function Dashboard() {
  const { items: members } = useCollection("members");
  const { items: crops } = useCollection("crops");
  const { items: sales } = useCollection("sales");
  const { items: inv } = useCollection("inventory");

  const harvestKg = crops.reduce((s, c) => s + c.quantityKg, 0);
  const live = sales.filter((s) => s.status !== "cancelled");
  const value = (xs: typeof sales) => xs.reduce((s, r) => s + r.quantityKg * r.pricePerKg, 0);
  const revenue = value(live);
  const paid = value(live.filter((s) => s.status === "paid"));
  const pending = revenue - paid;
  const active = members.filter((m) => m.status === "active");
  const low = inv.filter((i) => i.quantity < i.minimum);

  const byCrop = Object.entries(crops.reduce<Record<string, number>>((a, c) => ({ ...a, [c.name]: (a[c.name] || 0) + c.quantityKg }), {})).sort((a, b) => b[1] - a[1]);
  const maxCrop = byCrop[0]?.[1] || 1;
  const byMember = Object.entries(crops.reduce<Record<string, number>>((a, c) => ({ ...a, [c.memberName]: (a[c.memberName] || 0) + c.quantityKg }), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const recent = [...sales].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  const kpis = [
    { label: "إجمالي الحصاد", value: fmt(harvestKg), unit: "كغ", hint: `${fmt(crops.length)} سجل حصاد`, href: "/crops" },
    { label: "قيمة المبيعات", value: money(revenue), hint: `${fmt(live.length)} صفقة فعّالة`, href: "/sales" },
    { label: "مستحق التحصيل", value: money(pending), hint: revenue ? `${fmt((paid / revenue) * 100, 1)}٪ محصّل` : "لا مبيعات", href: "/sales" },
    { label: "الأعضاء الفاعلون", value: fmt(active.length), unit: `من ${fmt(members.length)}`, hint: `${fmt(active.reduce((s, m) => s + m.area, 0), 1)} دونم مزروعة`, href: "/members" },
  ];

  return (
    <div className="space-y-6">
      <header className="rise">
        <p className="text-sm text-primary">موسم القطاف</p>
        <h1 className="font-display text-3xl md:text-4xl">نظرة على التعاونية</h1>
        <p className="mt-1 text-sm text-muted-foreground">كل الأرقام هنا محسوبة مباشرة من سجلات الحصاد والمبيعات والأعضاء والمخزون.</p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k, i) => (
          <Link key={k.label} href={k.href} data-testid={`card-kpi-${i}`} style={{ animationDelay: `${i * 60}ms` }}
            className="rise group relative overflow-hidden rounded-xl border bg-card p-4 transition-transform duration-300 hover:-translate-y-0.5">
            <div className="absolute inset-x-0 top-0 h-0.5 origin-right scale-x-0 bg-primary transition-transform duration-500 group-hover:scale-x-100" />
            <div className="flex items-center justify-between text-xs text-muted-foreground">{k.label}<ArrowLeft className="size-3.5 opacity-0 transition-all group-hover:-translate-x-1 group-hover:opacity-100" /></div>
            <div className="num mt-2 font-display text-2xl">{k.value} {k.unit && <span className="text-sm text-muted-foreground">{k.unit}</span>}</div>
            <div className="mt-1 text-xs text-muted-foreground">{k.hint}</div>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rise rounded-xl border bg-card p-5 lg:col-span-3" style={{ animationDelay: "240ms" }}>
          <div className="mb-4 flex items-baseline justify-between"><h2 className="font-display text-lg">الحصاد حسب المحصول</h2><span className="text-xs text-muted-foreground">بالكيلوغرام</span></div>
          {byCrop.length === 0 ? <p className="text-sm text-muted-foreground">لا سجلات حصاد.</p> : (
            <ul className="space-y-3">
              {byCrop.map(([name, kg], i) => (
                <li key={name} className="grid grid-cols-[5rem_1fr_5rem] items-center gap-3 text-sm">
                  <span className="font-medium">{name}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full origin-right rounded-full bg-primary transition-transform" style={{ width: `${(kg / maxCrop) * 100}%`, opacity: 1 - i * 0.12, animation: `rise .6s ${300 + i * 70}ms both` }} />
                  </div>
                  <span className="num text-left text-muted-foreground">{fmt(kg)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rise rounded-xl border bg-card p-5 lg:col-span-2" style={{ animationDelay: "300ms" }}>
          <h2 className="mb-4 font-display text-lg">أكثر المزارعين قطفاً</h2>
          <ol className="space-y-2.5">
            {byMember.map(([name, kg], i) => (
              <li key={name} className="flex items-center gap-3 text-sm">
                <span className="num grid size-6 place-items-center rounded-full bg-accent text-xs text-primary">{fmt(i + 1)}</span>
                <span className="flex-1 truncate">{name}</span>
                <span className="num text-muted-foreground">{fmt(kg)} كغ</span>
              </li>
            ))}
            {byMember.length === 0 && <p className="text-sm text-muted-foreground">لا بيانات.</p>}
          </ol>
        </section>

        <section className="rise rounded-xl border bg-card lg:col-span-3" style={{ animationDelay: "360ms" }}>
          <div className="flex items-center justify-between border-b px-5 py-3"><h2 className="font-display text-lg">آخر المبيعات</h2><Link href="/sales" className="text-xs text-primary hover:underline" data-testid="link-all-sales">كل المبيعات</Link></div>
          <ul className="divide-y">
            {recent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.customer}</div><div className="num text-xs text-muted-foreground">{s.crop} · {fmt(s.quantityKg)} كغ · {date(s.date)}</div></div>
                <span className="num font-semibold">{money(s.quantityKg * s.pricePerKg)}</span>
                <StatusPill tone={s.status === "paid" ? "olive" : s.status === "pending" ? "amber" : "slate"}>{saleStatus[s.status]}</StatusPill>
              </li>
            ))}
            {recent.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">لا مبيعات مسجلة.</li>}
          </ul>
        </section>

        <section className="rise rounded-xl border bg-card p-5 lg:col-span-2" style={{ animationDelay: "420ms" }}>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg">تنبيهات المخزون</h2><Link href="/inventory" className="text-xs text-primary hover:underline" data-testid="link-inventory">المخزون</Link></div>
          {low.length === 0 ? <p className="text-sm text-muted-foreground">كل الأصناف فوق الحد الأدنى.</p> : (
            <ul className="space-y-2">
              {low.map((i) => (
                <li key={i.id} className="flex items-center gap-3 rounded-lg bg-[hsl(36_80%_50%/.09)] px-3 py-2 text-sm">
                  <AlertTriangle className="size-4 shrink-0 text-[hsl(30_70%_38%)]" />
                  <span className="flex-1 truncate">{i.name}</span>
                  <span className="num text-xs text-muted-foreground">{fmt(i.quantity)} / {fmt(i.minimum)} {i.unit}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

import { Link } from "wouter";
import { Check, ArrowLeft } from "lucide-react";
import { useTrace, accepted, isLegacy, remaining, ledger, kg, money, dt, actionLabel, can } from "@/lib/trace";
import { PageHead, Panel, Status } from "@/components/trace-ui";
import { cn } from "@/lib/utils";

export default function Overview() {
  const { state: s } = useTrace();
  const cur = s.deliveries.filter((d) => !isLegacy(d));
  const legacyCount = s.deliveries.length - cur.length;
  const waitingEval = cur.filter((d) => d.status === "received");
  const waitingApprove = cur.filter((d) => d.status === "evaluated");
  const shippable = cur.filter((d) => d.status === "approved" && remaining(s, d) > 0);
  const received = cur.reduce((a, d) => a + d.weight, 0);
  const acc = cur.filter((d) => d.evaluations.length).reduce((a, d) => a + accepted(d), 0);
  const bal: Record<string, { due: number; paid: number }> = {};
  for (const g of s.growers) for (const l of ledger(s, g.id)) { bal[l.currency] ??= { due: 0, paid: 0 }; bal[l.currency].due += l.due; bal[l.currency].paid += l.paid; }
  const steps = [
    { label: "سجّل أول مزارع", done: s.growers.length > 0, href: "/growers" },
    { label: "استلم أول توريد على الميزان", done: s.deliveries.length > 0, href: "/deliveries" },
    { label: "قيّم التوريد وحدد الوزن المقبول", done: s.deliveries.some((d) => d.evaluations.length), href: "/deliveries" },
    { label: "اعتمد سعراً للمحصول والدرجة", done: s.prices.length > 0, href: "/pricing" },
    { label: "اعتمد التوريد بالسعر لتنشأ المستحقات", done: s.deliveries.some((d) => d.status === "approved"), href: "/deliveries" },
  ];
  const allDone = steps.every((x) => x.done);

  return (
    <div>
      <PageHead kicker={`مرحباً ${s.currentUser.name}`} title="لوحة التشغيل" sub={`أرقام محسوبة من سير العمل الحالي فقط، تتحدث كل ٣٠ ثانية.${legacyCount ? ` ${legacyCount} توريداً تاريخياً مستبعد من المجاميع.` : ""}`} />
      {!allDone && (
        <Panel title="مسار العمل" className="mb-6">
          <ol className="grid gap-2 md:grid-cols-5">
            {steps.map((st, i) => (
              <li key={i}>
                <Link href={st.href} data-testid={`link-step-${i}`} className={cn("flex h-full items-start gap-2 rounded-lg border p-3 text-sm transition hover:border-primary/40", st.done ? "border-secondary bg-secondary/40" : "bg-background")}>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs", st.done ? "bg-secondary-foreground text-secondary" : "bg-primary/10 text-primary")}>{st.done ? <Check className="size-3.5" /> : i + 1}</span>
                  {st.label}
                </Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["المزارعون", String(s.growers.length)], ["الوزن المستلم (الحالي)", kg(received)], ["الوزن المقبول (الحالي)", kg(acc)], ["الشحنات", String(s.shipments.length)],
        ].map(([l, v], i) => (
          <div key={l} className="rise rounded-xl border bg-card p-4" style={{ animationDelay: `${i * 60}ms` }}>
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="num mt-1 font-display text-2xl" data-testid={`stat-${i}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="بانتظار إجراء" className="lg:col-span-2">
          {[["بانتظار التقييم", waitingEval], ["بانتظار الاعتماد", waitingApprove]].map(([t, list]) => (
            <div key={t as string} className="mb-4 last:mb-0">
              <div className="mb-2 text-xs font-medium text-muted-foreground">{t as string} ({(list as typeof waitingEval).length})</div>
              {(list as typeof waitingEval).length === 0 ? <div className="text-sm text-muted-foreground">لا شيء معلّق.</div> :
                <ul className="divide-y rounded-lg border">{(list as typeof waitingEval).slice(0, 6).map((d) => (
                  <li key={d.id}><Link href={`/deliveries/${d.id}`} data-testid={`link-pending-${d.id}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted/50">
                    <span><span className="num font-medium">{d.number}</span> · {s.growers.find((g) => g.id === d.growerId)?.name} · {d.crop}</span>
                    <span className="flex items-center gap-2"><Status s={d.status} /><ArrowLeft className="size-4 opacity-40" /></span>
                  </Link></li>))}</ul>}
            </div>
          ))}
          <div className="text-xs text-muted-foreground">توريدات معتمدة متاحة للشحن: <span className="num font-medium text-foreground">{shippable.length}</span></div>
        </Panel>
        {can(s.currentUser, "finance") && <Panel title="المستحقات حسب العملة">
          {Object.keys(bal).length === 0 ? <p className="text-sm text-muted-foreground">لا مستحقات بعد — تنشأ عند اعتماد التوريد بسعر.</p> :
            <div className="space-y-3">{Object.entries(bal).map(([c, v]) => (
              <div key={c} className="rounded-lg bg-muted/60 p-3 text-sm" data-testid={`balance-${c}`}>
                <div className="font-display text-base">{c}</div>
                <div className="num mt-1 grid grid-cols-3 gap-1 text-xs"><span>مستحق<br /><b>{money(v.due, "")}</b></span><span>مدفوع<br /><b>{money(v.paid, "")}</b></span><span>رصيد<br /><b className="text-primary">{money(v.due - v.paid, "")}</b></span></div>
              </div>))}</div>}
        </Panel>}
      </div>
      <Panel title="آخر النشاطات" className="mt-6" aside={can(s.currentUser, "admin") && <Link href="/audit" className="text-xs text-primary hover:underline">السجل الكامل</Link>}>
        {s.audit.length === 0 ? <p className="text-sm text-muted-foreground">لم تُسجّل أي عملية بعد.</p> :
          <ul className="space-y-2 text-sm">{[...s.audit].reverse().slice(0, 6).map((a) => (
            <li key={a.id} className="flex flex-wrap gap-x-3"><span className="num text-xs text-muted-foreground">{dt(a.at)}</span><b>{actionLabel[a.action] ?? a.action}</b><span className="text-muted-foreground">{a.actor} — {a.details}</span></li>))}</ul>}
      </Panel>
    </div>
  );
}

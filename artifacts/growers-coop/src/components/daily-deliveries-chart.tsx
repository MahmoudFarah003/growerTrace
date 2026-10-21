import { useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const DAY = 86400000;
const parse = (s: string) => { const t = Date.parse(s.slice(0, 10) + "T00:00:00Z"); return isNaN(t) ? null : t; };
const dateFmt = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", timeZone: "UTC" });
const fullFmt = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const nf = new Intl.NumberFormat("ar-EG");

export type DayPoint = { t: number; count: number };

export function buildDays(items: { date: string; count: number }[], from: string | null, to: string | null): DayPoint[] {
  const map = new Map<number, number>();
  for (const it of items) { const t = parse(it.date); if (t != null) map.set(t, (map.get(t) ?? 0) + it.count); }
  const keys = [...map.keys()].sort((a, b) => a - b);
  const start = (from ? parse(from) : null) ?? keys[0];
  const end = (to ? parse(to) : null) ?? keys[keys.length - 1];
  if (start == null || end == null || end < start) return [];
  const out: DayPoint[] = [];
  for (let t = start; t <= end; t += DAY) out.push({ t, count: map.get(t) ?? 0 });
  return out;
}

export function DailyDeliveriesChart({ days }: { days: DayPoint[] }) {
  const max = useMemo(() => Math.max(0, ...days.map((d) => d.count)), [days]);
  const ticks = useMemo(() => {
    const n = days.length; if (!n) return [];
    const step = Math.max(1, Math.ceil(n / 6));
    const r = days.filter((_, i) => i % step === 0).map((d) => d.t);
    if (r[r.length - 1] !== days[n - 1].t && n > 1) r.push(days[n - 1].t);
    return r;
  }, [days]);
  const first = days[0]?.t ?? 0, last = days[days.length - 1]?.t ?? 0;
  return (
    <div className="h-64 w-full md:h-72" dir="ltr" role="img" aria-label={`عدد التسليمات اليومية عبر ${nf.format(days.length)} يوماً؛ أعلى عدد في يوم واحد ${nf.format(max)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ top: 8, right: 12, left: 0, bottom: 4 }} barCategoryGap="15%">
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="t" type="number" scale="time" domain={[first - DAY / 2, last + DAY / 2]} ticks={ticks}
            tickFormatter={(t: number) => dateFmt.format(t)} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} reversed />
          <YAxis orientation="right" allowDecimals={false} domain={[0, Math.max(1, max)]} width={36} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} tickFormatter={(v: number) => nf.format(v)} />
          <Tooltip cursor={{ fill: "hsl(var(--accent))", opacity: 0.5 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as DayPoint;
              return <div dir="rtl" className="rounded-lg border bg-card px-3 py-2 text-sm shadow-sm"><div className="text-muted-foreground">{fullFmt.format(p.t)}</div><div className="font-bold">{nf.format(p.count)} تسليمات</div></div>;
            }} />
          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} minPointSize={0} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export { fullFmt as dayFullFormat };

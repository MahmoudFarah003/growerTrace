import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { Download, Printer, FileWarning, CheckCircle2, AlertTriangle, Settings2, Clock } from "lucide-react";
import {
  useGetTraceabilityReport, getGetTraceabilityReportQueryKey,
  type TraceabilityReport, type TraceabilityShipment, type TraceabilityDelivery,
} from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { can } from "@/lib/trace";
import { PageHead, Panel, Empty, Table, Btn, Skeleton, inputCls, GradeDisplay, GradeHelper, GRADE_HELPER, gradeText } from "@/components/trace-ui";

const fmt = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const kgv = (n: number | null | undefined) => n == null ? "غير مسجل" : `${fmt(n)} كغ`;
const na = (v: string | null | undefined) => v == null || v === "" ? "غير مسجل" : v;
const legibleAr = (l: boolean | null) => l === true ? "مقروء" : l === false ? "غير مقروء" : "غير مسجل";
const certAr = (c: boolean | null) => c === true ? "نعم / Yes" : c === false ? "لا / No" : "غير مسجل / Not recorded";
const genAt = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? s : d.toLocaleString("en-GB"); };
const secs = (ms: number) => (ms / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
const pct = (s: TraceabilityShipment) => {
  if (!s.deliveryCount) return "0";
  if (s.ready && s.completeCount === s.deliveryCount) return "100";
  const v = Math.floor((s.completeCount / s.deliveryCount) * 1000) / 10;
  return String(Math.min(v, 99.9));
};
const optLabel = (s: TraceabilityShipment) => `شحنة #${s.id} – ${na(s.buyerName)} – ${na(s.buyerCountry)} – ${na(s.date)}`;

function CertBadge() {
  return <span className="inline-block whitespace-nowrap rounded-full bg-[hsl(36_70%_90%)] px-2.5 py-0.5 text-xs font-medium text-[hsl(28_70%_28%)]">تتطلب شهادة</span>;
}

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^\s*[=+\-@\t\r|%]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

function exportCsv(r: TraceabilityReport, s: TraceabilityShipment) {
  const rows: unknown[][] = [
    ["Traceability Report / تقرير التتبع"],
    ["التعاونية / Cooperative", r.cooperativeName],
    ["تاريخ الإنشاء / Generated", genAt(r.generatedAt)],
    ["الشحنة / Shipment", `#${s.id}`],
    ["المشتري / Buyer", s.buyerName ?? ""], ["البلد / Country", s.buyerCountry ?? ""],
    ["حالة العقد / Contract status", s.contractStatus ?? ""], ["الوجهة / Destination", s.destination ?? ""],
    ["التاريخ / Date", s.date ?? ""], ["تتطلب شهادة / Certification required", certAr(s.certificationRequired)],
    ["وزن الشحنة المسجل / Reported weight (kg)", s.reportedWeightKg ?? ""],
    ["مجموع أوزان التسليمات / Linked deliveries weight (kg)", s.linkedWeightKg ?? ""],
    ["الاكتمال / Completeness", `${s.completeCount} / ${s.deliveryCount} (${pct(s)}%)`],
    ["درجة الجودة / Quality grade", GRADE_HELPER],
    ["حالة السجل / Record status", s.ready ? "جاهز للتدقيق / Ready for audit (record completeness, not a certificate)" : "غير مكتمل / Incomplete"],
    [],
    ["التسليم / Delivery", "المزارع / Grower", "القرية / Village", "التاريخ / Date", "الوزن (كغ) / Weight (kg)", "درجة الجودة / Quality grade", "المقيّم / Grader", "المقروئية / Legible", "ملاحظات / Notes", "مكتمل / Complete", "الأسباب / Reasons"],
    ...s.deliveries.map((d) => [d.id, d.growerName ?? "", d.village ?? "", d.date ?? "", d.weightKg ?? "", gradeText(d.grade), d.graderName ?? "", legibleAr(d.legible), d.notes ?? "", d.complete ? "نعم" : "لا", d.reasons.join(" | ")]),
    [],
    ["المزارع / Grower", "عدد التسليمات / Count", "الوزن (كغ) / Weight (kg)"],
    ...s.growerTotals.map((g) => [g.growerName ?? "غير معروف", g.count, g.weightKg ?? ""]),
    [],
    ["درجة الجودة / Quality grade", "عدد التسليمات / Count", "الوزن (كغ) / Weight (kg)"],
    ...s.gradeTotals.map((g) => [gradeText(g.grade), g.count, g.weightKg ?? ""]),
  ];
  const csv = "\uFEFF" + rows.map((l) => l.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `traceability-shipment-${s.id}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Bar({ s }: { s: TraceabilityShipment }) {
  return <progress className="trace-progress h-2.5 w-full overflow-hidden rounded-full" max={s.deliveryCount || 1} value={s.completeCount}
    aria-label={`${s.completeCount} من ${s.deliveryCount} تسليمات مكتملة`} />;
}

function DeliveryRow({ d, canFinance }: { d: TraceabilityDelivery; canFinance: boolean }) {
  const inc = !d.complete;
  return (
    <tr className={`align-top ${inc ? "bg-[hsl(48_90%_92%)]" : ""}`} data-testid={`row-trace-delivery-${d.id}`}>
      <td className="num px-3 py-2">#{d.id}</td>
      <td className="px-3 py-2">{na(d.growerName)}</td>
      <td className="px-3 py-2">{na(d.village)}</td>
      <td className="num px-3 py-2">{na(d.date)}</td>
      <td className="num px-3 py-2">{kgv(d.weightKg)}</td>
      <td className="px-3 py-2"><GradeDisplay grade={d.grade} /></td>
      <td className="px-3 py-2">{na(d.graderName)}</td>
      <td className="px-3 py-2 text-xs">{legibleAr(d.legible)}{d.notes && <div className="mt-1 text-muted-foreground">{d.notes}</div>}</td>
      <td className="px-3 py-2 text-xs">
        {inc ? <>
          <ul className="space-y-0.5 text-[hsl(30_70%_26%)]">{d.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>
          {d.growerId != null && <div className="no-print mt-1.5">
            <Link href={`/payments/${d.growerId}?delivery=${d.id}#delivery-${d.id}`} className="font-medium text-primary hover:underline" data-testid={`link-complete-${d.id}`}>استكمال السجل</Link>
            {!canFinance && <div className="text-[11px] text-muted-foreground">يتطلب صلاحية المالية/المراجعة</div>}
          </div>}
        </> : <span className="text-primary">مكتمل</span>}
      </td>
    </tr>
  );
}

function Report({ r, s, canFinance }: { r: TraceabilityReport; s: TraceabilityShipment; canFinance: boolean }) {
  return (
    <article className="print-receipt print-long trace-report rise space-y-5 rounded-2xl border bg-card p-5 md:p-7" data-testid="traceability-report">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <div className="text-xs text-muted-foreground">تقرير التتبع · Traceability Report</div>
          <h2 className="font-display text-2xl">{r.cooperativeName}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">شحنة #{s.id} · Shipment #{s.id} {s.certificationRequired === true && <CertBadge />}</div>
        </div>
        <div className="num text-end text-xs text-muted-foreground">
          <div>تاريخ الإنشاء · Generated: {genAt(r.generatedAt)}</div>
          <div>تم إنشاء التقرير خلال {secs(r.generationMs)} ثانية</div>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
        {([["المشتري · Buyer", na(s.buyerName)], ["البلد · Country", na(s.buyerCountry)], ["حالة العقد · Contract", na(s.contractStatus)],
          ["الوجهة · Destination", na(s.destination)], ["التاريخ · Date", na(s.date)], ["تتطلب شهادة · Certification required", certAr(s.certificationRequired)]] as const).map(([k, v]) => (
          <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>))}
      </dl>

      <section className={`flex gap-3 rounded-xl p-4 ${s.ready ? "bg-primary/10 text-primary" : "bg-[hsl(20_80%_93%)] text-[hsl(14_70%_32%)]"}`} role="status">
        {s.ready ? <CheckCircle2 className="mt-0.5 size-5 shrink-0" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0" />}
        <div>
          <div className="font-display text-lg">{s.ready ? "جاهز للتدقيق · Ready for audit" : "سجل التتبع غير مكتمل – لا يستوفي متطلبات الشهادة"}</div>
          <p className="text-xs opacity-80">يشير هذا إلى اكتمال السجلات المسجّلة فقط، وليس إصداراً لشهادة. · Reflects record completeness only; this is not an issued certification.</p>
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-baseline justify-between text-sm">
          <span className="font-medium">الاكتمال · Completeness</span>
          <span className="num">{s.completeCount} من {s.deliveryCount} تسليمات مكتملة ({pct(s)}%)</span>
        </div>
        <Bar s={s} />
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-muted/60 p-3"><div className="text-xs text-muted-foreground">وزن الشحنة المسجل · Reported shipment weight</div><div className="num font-display text-lg">{kgv(s.reportedWeightKg)}</div></div>
        <div className="rounded-lg bg-muted/60 p-3"><div className="text-xs text-muted-foreground">مجموع أوزان التسليمات · Sum of linked deliveries</div><div className="num font-display text-lg">{kgv(s.linkedWeightKg)}</div></div>
        <p className="col-span-2 text-xs text-muted-foreground">يُعرض الوزنان كما سُجّلا للعلم؛ اختلافهما لا يعني خطأ. · Both figures shown as recorded, for information.</p>
      </section>

      <section>
        <h3 className="font-display mb-2 text-base">التسليمات المرتبطة · Linked deliveries ({s.deliveries.length})</h3>
        <p className="mb-2 text-xs text-muted-foreground">درجة الجودة · Quality grade: <span dir="ltr">{GRADE_HELPER}</span></p>
        {s.deliveries.length === 0 ? <p className="text-sm text-muted-foreground">لا تسليمات مرتبطة بهذه الشحنة.</p> :
          <Table head={["التسليم / Delivery", "المزارع / Grower", "القرية / Village", "التاريخ / Date", "الوزن / Weight (kg)", "درجة الجودة / Quality grade", "المقيّم / Grader", "المقروئية والملاحظات / Legibility & notes", "الاكتمال / Completeness"]}>
            {s.deliveries.map((d) => <DeliveryRow key={d.id} d={d} canFinance={canFinance} />)}
          </Table>}
      </section>

      <section className="grid gap-5 md:grid-cols-2">
        <div><h3 className="font-display mb-2 text-base">حسب المزارع · By grower</h3>
          <Table head={["المزارع / Grower", "التسليمات / Count", "الوزن / Weight (kg)"]}>
            {s.growerTotals.map((g, i) => <tr key={i}><td className="px-3 py-2">{g.growerName ?? "غير معروف"}</td><td className="num px-3">{g.count}</td><td className="num px-3">{kgv(g.weightKg)}</td></tr>)}
          </Table></div>
        <div><h3 className="font-display mb-2 text-base">حسب درجة الجودة · By quality grade</h3><GradeHelper className="mb-2" />
          <Table head={["درجة الجودة / Quality grade", "التسليمات / Count", "الوزن / Weight (kg)"]}>
            {s.gradeTotals.map((g, i) => <tr key={i} className={g.grade == null ? "bg-[hsl(48_90%_92%)]" : ""}><td className="px-3 py-2"><GradeDisplay grade={g.grade} /></td><td className="num px-3">{g.count}</td><td className="num px-3">{kgv(g.weightKg)}</td></tr>)}
          </Table></div>
      </section>
    </article>
  );
}

export default function Traceability() {
  const { user } = useAuth();
  const q = useGetTraceabilityReport({ query: { queryKey: getGetTraceabilityReportQueryKey(), refetchInterval: 30000, refetchOnMount: "always", refetchOnWindowFocus: true } });
  const r = q.data;
  const search = useSearch();
  const wanted = useMemo(() => { const v = Number(new URLSearchParams(search).get("shipment")); return Number.isInteger(v) && v > 0 ? v : null; }, [search]);
  const [sel, setSel] = useState<number | null>(wanted);
  useEffect(() => { if (wanted != null) setSel(wanted); }, [wanted]);
  const ships = useMemo(() => r?.shipments ?? [], [r]);
  useEffect(() => { if (ships.length && (sel == null || !ships.some((x) => x.id === sel))) setSel(ships[0].id); }, [ships, sel]);
  const s = ships.find((x) => x.id === sel);
  const canFinance = can(user, "finance");

  return (
    <div>
      <div className="no-print">
        <PageHead kicker="الأثر حتى المزارع · Traceability" title="التتبع"
          sub="المصدر المسجّل لكل شحنة كما هو في السجلات — للمشترين الأوروبيين. هذه الشاشة لا تُصدر شهادات."
          action={<Link href="/shipments/manage" className="inline-flex h-10 items-center gap-2 rounded-md border border-primary/25 px-4 text-sm font-medium text-primary hover:bg-accent" data-testid="link-manage-shipments"><Settings2 className="size-4" />إدارة الشحنات</Link>} />
      </div>
      {q.isLoading ? <Skeleton /> : q.isError || !r ? (
        <Panel><div className="flex flex-col items-center gap-3 py-8 text-center">
          <FileWarning className="size-8 text-destructive" /><div className="font-display text-lg">تعذّر تحميل تقرير التتبع</div>
          <Btn variant="ghost" onClick={() => q.refetch()}>إعادة المحاولة</Btn></div></Panel>
      ) : ships.length === 0 ? <Empty title="لا شحنات بعد" body="لا توجد شحنات مسجلة لعرض أثرها." href="/shipments/manage" cta="إدارة الشحنات" /> : (
        <div className="space-y-6">
          <Panel className="no-print">
            <div className="flex flex-wrap items-end gap-4">
              <label className="min-w-0 flex-1 text-xs text-muted-foreground">الشحنة
                <select className={inputCls + " mt-1"} value={sel ?? ""} onChange={(e) => setSel(Number(e.target.value))} data-testid="select-trace-shipment">
                  {ships.map((x) => <option key={x.id} value={x.id}>{optLabel(x)}</option>)}
                </select></label>
              {s?.certificationRequired === true && <CertBadge />}
              <div className="flex flex-wrap items-center gap-2">
                {can(user, "export") && <Btn variant="ghost" disabled={!s} onClick={() => window.print()} data-testid="button-export-pdf"><Printer className="size-4" />تصدير PDF</Btn>}
                {can(user, "export") && s && <Btn variant="ghost" onClick={() => exportCsv(r, s)} data-testid="button-export-csv"><Download className="size-4" />تصدير Excel/CSV</Btn>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
              <span>تصدير PDF يفتح نافذة الطباعة — اختر «الحفظ كملف PDF».</span>
              <span className="num inline-flex items-center gap-1"><Clock className="size-3.5" />تم إنشاء التقرير خلال {secs(r.generationMs)} ثانية · {genAt(r.generatedAt)}</span>
            </div>
          </Panel>

          {s && <Report r={r} s={s} canFinance={canFinance} />}

          <Panel title={`ملخص جميع الشحنات (${ships.length})`} className="no-print">
            <Table head={["الشحنة", "المشتري", "البلد", "التاريخ", "الاكتمال", "الشهادة", "الحالة"]}>
              {ships.map((x) => (
                <tr key={x.id} onClick={() => setSel(x.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(x.id); } }}
                  aria-selected={x.id === sel} className={`cursor-pointer transition hover:bg-accent/40 ${x.id === sel ? "bg-accent/60" : ""}`} data-testid={`row-trace-summary-${x.id}`}>
                  <td className="num px-3 py-2.5 font-medium">#{x.id}</td><td className="px-3">{na(x.buyerName)}</td><td className="px-3">{na(x.buyerCountry)}</td><td className="num px-3">{na(x.date)}</td>
                  <td className="num min-w-36 px-3"><div className="mb-1 text-xs">{x.completeCount}/{x.deliveryCount} · {pct(x)}%</div><Bar s={x} /></td>
                  <td className="px-3">{x.certificationRequired === true ? <CertBadge /> : x.certificationRequired === false ? "لا" : "غير مسجل"}</td>
                  <td className="px-3 text-xs">{x.ready ? <span className="text-primary">جاهز للتدقيق</span> : <span className="text-[hsl(14_70%_38%)]">غير مكتمل</span>}</td>
                </tr>))}
            </Table>
          </Panel>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearch, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Printer, AlertTriangle, ArrowRight, FileWarning, Ship, Info } from "lucide-react";
import {
  useGetOfficialPaymentsReport, getGetOfficialPaymentsReportQueryKey, useCompleteMissingDeliveryGrade,
  getGetTraceStateQueryKey, getGetTraceSummaryQueryKey, getGetTraceabilityReportQueryKey, getGetCooperativeDashboardQueryKey,
  type OfficialPaymentsReport, type OfficialReportGrower, type OfficialReportDelivery,
} from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { can, dt } from "@/lib/trace";
import { DeliveryValueEditor } from "@/components/delivery-value";
import { PaymentDisputePanel } from "@/components/payment-dispute";
import { DELIVERY_VALUE_NOTE } from "@/lib/delivery-value";
import { PageHead, Panel, Empty, Table, Btn, Skeleton, inputCls, GradeDisplay, GradeHelper, GRADE_HELPER, gradeText } from "@/components/trace-ui";

const fmt = (n: number | null | undefined, d = 3) => n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: d });
const kgv = (n: number | null | undefined) => n == null ? "غير مسجل" : `${fmt(n)} كغ`;
const ils = (n: number | null | undefined) => n == null ? "غير مسجل" : `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ILS`;
const rate = (n: number | null | undefined) => n == null ? "—" : `${n.toLocaleString("en-US", { maximumFractionDigits: 4 })} ILS/كغ`;
const SHOW_DERIVED_RATE = false;

export const statusAr: Record<OfficialReportGrower["status"], string> = { paid: "مسددة", unpaid: "غير مسددة", disputed: "متنازع عليها", unrecorded: "لا دفعة مسجلة" };
const statusCls: Record<OfficialReportGrower["status"], string> = {
  paid: "bg-primary/10 text-primary", unpaid: "bg-[hsl(36_60%_92%)] text-[hsl(30_60%_28%)]",
  disputed: "bg-destructive/10 text-destructive", unrecorded: "bg-muted text-muted-foreground",
};

function StatusPill({ s }: { s: OfficialReportGrower["status"] }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${statusCls[s]}`}>{statusAr[s]}</span>;
}

export function diffText(g: OfficialReportGrower) {
  const { grossWeightKg: gw, shareKg: sh, differenceKg: d } = g;
  if (gw == null || sh == null) return "لا يمكن تحديد الفرق: أحد الوزنين غير مسجل.";
  if (sh < gw) return "الحصة المحسوبة أقل من الوزن الإجمالي؛ سبب الفرق غير مسجل.";
  if (sh > gw) return "الحصة المحسوبة أكبر من الوزن الإجمالي؛ سبب الفرق غير مسجل.";
  return d === 0 || d == null ? "الحصة المحسوبة مساوية للوزن الإجمالي؛ لا فرق." : "الحصة المحسوبة مساوية للوزن الإجمالي.";
}

const breakdownText = (g: OfficialReportGrower) =>
  g.gradeBreakdown.map((b) => `${gradeText(b.grade)}: ${b.weightKg == null ? "غير مسجل" : fmt(b.weightKg) + " كغ"} (${b.count})`).join(" | ");

function Breakdown({ g }: { g: OfficialReportGrower }) {
  return <div className="flex flex-wrap gap-1">{g.gradeBreakdown.map((b, i) => (
    <span key={i} className={`num rounded px-1.5 py-0.5 text-[11px] ${b.grade == null || b.grade.trim() === "" ? "grade-missing" : "bg-muted"}`}>
      {gradeText(b.grade)} · {b.weightKg == null ? "—" : fmt(b.weightKg)} ({b.count})</span>))}</div>;
}

function RangeLine({ r }: { r: OfficialPaymentsReport }) {
  return <span className="num">{r.dateFrom ?? "غير معروف"} — {r.dateTo ?? "غير معروف"}</span>;
}

function useReport(season: string) {
  const params = season ? { season } : undefined;
  return useGetOfficialPaymentsReport(params, { query: { queryKey: getGetOfficialPaymentsReportQueryKey(params), refetchInterval: 30000 } });
}

function ReportError({ onRetry, error }: { onRetry: () => void; error: unknown }) {
  const message = (error as {data?: {error?: string}} | null)?.data?.error;
  return <Panel><div className="flex flex-col items-center gap-3 py-8 text-center" data-testid="status-report-error">
    <FileWarning className="size-8 text-destructive" /><div className="font-display text-lg">تعذّر تحميل التقرير الرسمي</div>
    {message && <p className="text-sm text-muted-foreground">{message}</p>}
    <Btn variant="ghost" onClick={onRetry}>إعادة المحاولة</Btn></div></Panel>;
}

const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^\s*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

function exportCsv(r: OfficialPaymentsReport, rows: OfficialReportGrower[]) {
  const lines: unknown[][] = [
    ["الموسم", r.season], ["نطاق التسليمات", `${r.dateFrom ?? ""} - ${r.dateTo ?? ""}`], ["درجة الجودة", GRADE_HELPER], [],
    ["المزارع", "القرية", "الوزن الإجمالي (كغ)", "توزيع درجات الجودة", "الحصة (كغ)", "الفرق (كغ)", "المبلغ الرسمي (ILS)", ...(SHOW_DERIVED_RATE ? ["السعر الضمني (معلومة فقط)"] : []), "الحالة", "تاريخ الدفع", "ملاحظات النزاع", "سجلات غير مكتملة", "تحتاج مراجعة الدفع"],
    ...rows.map((g) => [g.name, g.village ?? "", g.grossWeightKg ?? "", breakdownText(g), g.shareKg ?? "", g.differenceKg ?? "", g.amountIls ?? "", ...(SHOW_DERIVED_RATE ? [g.impliedRate ?? ""] : []), statusAr[g.status], g.paidDate ?? "", g.disputeNotes ?? "", g.incomplete ? "نعم" : "لا", g.paymentReview ? "نعم" : "لا"]),
  ];
  const csv = "\uFEFF" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `payments-${r.season}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Payments() {
  const { user } = useAuth();
  const sp = new URLSearchParams(useSearch());
  const [, nav] = useLocation();
  const [season, setSeason] = useState("");
  const [onlyDisputed, setOnlyDisputed] = useState(false);
  const q = useReport(season);
  const r = q.data;
  const rows = useMemo(() => (r?.growers ?? []).filter((g) => !onlyDisputed || g.status === "disputed" || g.disputeFlag), [r, onlyDisputed]);
  const growerParam = sp.get("grower");
  const linked = growerParam && r ? r.growers.find((g) => String(g.id) === growerParam) : undefined;

  return (
    <div>
      <PageHead kicker="المحاسبة" title="تقرير الدفعات الرسمي"
        sub="الحصص والمبالغ معروضة كما سجّلتها التعاونية رسمياً. لا تُعاد حسابها ولا تُحوَّل، ولا تُسجَّل دفعات جزئية من هنا." />
      {q.isLoading ? <Skeleton /> : q.isError || !r ? <ReportError error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="space-y-6">
          {growerParam && (
            <div className="rise flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-accent/50 p-3 text-sm">
              {linked ? <><span>رابط مباشر إلى كشف <b>{linked.name}</b></span><Link href={`/payments/${linked.id}`} className="font-medium text-primary hover:underline">فتح الكشف</Link></>
                : <span className="text-muted-foreground">المزارع المطلوب غير موجود في تقرير موسم {r.season}.</span>}
            </div>)}
          <Panel>
            <div className="flex flex-wrap items-end gap-4">
              <label className="text-xs text-muted-foreground">الموسم
                <select className={inputCls + " mt-1 w-40"} value={season || r.season} onChange={(e) => setSeason(e.target.value)} data-testid="select-season">
                  {(r.seasons.length ? r.seasons : [r.season]).map((x) => <option key={x} value={x}>{x}</option>)}
                </select></label>
              <div className="text-sm"><div className="text-xs text-muted-foreground">نطاق تواريخ التسليمات</div><RangeLine r={r} /></div>
              <div className="text-sm"><div className="text-xs text-muted-foreground">تسليمات غير مشحونة بعد</div><span className="num font-medium">{r.unshippedCount}</span></div>
              <div className="ms-auto flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" checked={onlyDisputed} onChange={(e) => setOnlyDisputed(e.target.checked)} data-testid="toggle-disputed" />عرض المتنازع عليها فقط</label>
                {can(user, "export") && <Btn variant="ghost" onClick={() => exportCsv(r, rows)} data-testid="button-export"><Download className="size-4" />تصدير Excel/CSV</Btn>}
              </div>
            </div>
          </Panel>

          <Panel title={`المزارعون — موسم ${r.season} (${rows.length})`}>
            <p className="mb-2 text-xs text-muted-foreground">درجة الجودة: <span dir="ltr">{GRADE_HELPER}</span></p>
            {SHOW_DERIVED_RATE && <p className="mb-3 flex items-start gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />السعر الضمني = المبلغ ÷ الحصة، للعلم فقط وليس قاعدة تسعير.</p>}
            {rows.length === 0 ? <Empty title={onlyDisputed ? "لا نزاعات" : "لا مزارعين في هذا الموسم"} body={onlyDisputed ? "لا يوجد مزارع بحالة متنازع عليها ضمن هذا الموسم." : "لا توجد سجلات رسمية لهذا الموسم."} /> :
              <Table head={["المزارع", "الوزن الإجمالي", "توزيع درجات الجودة", "الحصة", "الفرق", "المبلغ الرسمي", ...(SHOW_DERIVED_RATE ? ["السعر الضمني"] : []), "الحالة"]}>
                {rows.map((g) => {
                  const disputed = g.status === "disputed";
                  return (
                    <tr key={g.id} onClick={() => nav(`/payments/${g.id}?season=${encodeURIComponent(r.season)}`)} className={`cursor-pointer align-top transition hover:bg-accent/40 ${disputed ? "bg-destructive/[0.06]" : ""}`} data-testid={`row-grower-${g.id}`}>
                      <td className="px-3 py-2.5"><Link href={`/payments/${g.id}?season=${encodeURIComponent(r.season)}`} className="font-medium text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{g.name}</Link>
                        <div className="text-xs text-muted-foreground">{g.village ?? ""}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {g.incomplete && <span className="rounded bg-[hsl(48_90%_88%)] px-1.5 py-0.5 text-[11px] text-[hsl(35_70%_25%)]">سجلات غير مكتملة</span>}
                          {g.paymentReview && <span className="rounded bg-[hsl(36_60%_92%)] px-1.5 py-0.5 text-[11px] text-[hsl(30_60%_28%)]">الدفعة قد تحتاج مراجعة</span>}
                        </div></td>
                      <td className="num px-3 py-2.5">{kgv(g.grossWeightKg)}</td>
                      <td className="px-3 py-2.5"><Breakdown g={g} /></td>
                      <td className="num px-3 py-2.5">{kgv(g.shareKg)}</td>
                      <td className="num px-3 py-2.5">{g.differenceKg == null ? "—" : `${fmt(g.differenceKg)} كغ`}<div className="mt-1 min-w-32 text-xs text-muted-foreground">{diffText(g)}</div></td>
                      <td className="num px-3 py-2.5 font-semibold">{ils(g.amountIls)}</td>
                      {SHOW_DERIVED_RATE && <td className="num px-3 py-2.5 text-xs text-muted-foreground">{rate(g.impliedRate)}</td>}
                      <td className="px-3 py-2.5">{disputed ? <Link href={`/payments/${g.id}?season=${encodeURIComponent(r.season)}#payment-dispute`} className="inline-block rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={e => e.stopPropagation()} aria-label={`فتح اعتراض دفعة ${g.name}`} data-testid={`link-dispute-${g.id}`}><StatusPill s={g.status} /></Link> : <StatusPill s={g.status} />}{disputed && g.disputeNotes && <div className="mt-1 max-w-[16rem] text-xs text-destructive">{g.disputeNotes}</div>}</td>
                    </tr>);
                })}
              </Table>}
          </Panel>

          <Shipments r={r} />
        </div>
      )}
    </div>
  );
}

function Shipments({ r }: { r: OfficialPaymentsReport }) {
  return (
    <Panel title={`الشحنات (${r.shipments.length})`}>
      <p className="mb-3 text-xs text-muted-foreground">يُعرض الوزنان جنباً إلى جنب كما سُجّلا؛ اختلافهما لا يعني خطأ ولا يُعدَّل تلقائياً.</p>
      {r.shipments.length === 0 ? <p className="text-sm text-muted-foreground">لا شحنات في هذا الموسم.</p> :
        <Table head={["الشحنة", "الوجهة", "وزن الشحنة المسجل", "مجموع أوزان تسليماتها"]}>
          {r.shipments.map((s) => (
            <tr key={s.id}><td className="num px-3 py-2"><Ship className="me-1 inline size-3.5 text-primary" />#{s.id}</td><td className="px-3">{s.destination ?? "غير معروف"}</td>
              <td className="num px-3">{kgv(s.reportedWeightKg)}</td><td className="num px-3">{kgv(s.linkedWeightKg)}</td></tr>))}
        </Table>}
    </Panel>
  );
}

function errMsg(e: unknown) {
  const d = (e as { data?: { error?: string; message?: string } } | null)?.data;
  return d?.error || d?.message || "تعذّر تأكيد حفظ درجة الجودة. حدّث الصفحة للتحقق قبل إعادة المحاولة.";
}

function GradeFill({ d, r }: { d: OfficialReportDelivery; r: OfficialPaymentsReport }) {
  const qc = useQueryClient();
  const m = useCompleteMissingDeliveryGrade();
  const [grade, setGrade] = useState("");
  const [grader, setGrader] = useState("");
  const [err, setErr] = useState("");
  async function save() {
    if (!grade || !grader) { setErr("اختر درجة الجودة واسم المقيّم"); return; }
    setErr("");
    try {
      await m.mutateAsync({ id: d.id, data: { grade, graderName: grader } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: [getGetOfficialPaymentsReportQueryKey()[0]] }),
        qc.invalidateQueries({ queryKey: getGetTraceStateQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetTraceSummaryQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetTraceabilityReportQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetCooperativeDashboardQueryKey() }),
      ]);
    } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <div className="no-print mt-2 flex flex-wrap items-center gap-2">
      <select aria-label="درجة الجودة" className={inputCls + " h-9 w-32"} value={grade} onChange={(e) => setGrade(e.target.value)} data-testid={`select-grade-${d.id}`}>
        <option value="">اختيار درجة الجودة</option>{r.grades.map((x) => <option key={x} value={x}>{x}</option>)}</select>
      <select aria-label="المقيّم" className={inputCls + " h-9 w-40"} value={grader} onChange={(e) => setGrader(e.target.value)} data-testid={`select-grader-${d.id}`}>
        <option value="">— المقيّم —</option>{r.graders.map((x) => <option key={x} value={x}>{x}</option>)}</select>
      <Btn className="h-9" disabled={m.isPending} onClick={save} data-testid={`button-save-grade-${d.id}`}>{m.isPending ? "جارٍ الحفظ" : "حفظ درجة الجودة"}</Btn>
      {err && <span className="w-full text-xs text-destructive" role="alert">{err}</span>}
    </div>
  );
}

export function PaymentDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const search = useSearch();
  const [season, setSeason] = useState(() => new URLSearchParams(search).get("season") ?? "");
  const q = useReport(season);
  const r = q.data;
  const g = r?.growers.find((x) => String(x.id) === id);
  const canFill = can(user, "evaluation", "deliveries.edit");
  const [printedAt, setPrintedAt] = useState(() => new Date().toLocaleString("en-GB"));
  const focusId = new URLSearchParams(search).get("delivery");
  const loaded = !!g;
  useEffect(() => {
    if (!focusId || !loaded) return;
    const el = document.getElementById(`review-delivery-${focusId}`) ?? document.getElementById(`delivery-${focusId}`);
    if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
  }, [focusId, loaded]);

  if (q.isLoading) return <Skeleton />;
  if (q.isError || !r) return <ReportError error={q.error} onRetry={() => q.refetch()} />;
  const missing = g?.deliveries.filter((d) => d.grade == null) ?? [];
  const focused = focusId ? g?.deliveries.find((d) => String(d.id) === focusId) : undefined;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/payments" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ArrowRight className="size-4" />تقرير الدفعات</Link>
        <div className="flex items-center gap-2">
          <select aria-label="الموسم" className={inputCls + " h-9 w-36"} value={season || r.season} onChange={(e) => setSeason(e.target.value)}>
            {(r.seasons.length ? r.seasons : [r.season]).map((x) => <option key={x} value={x}>{x}</option>)}</select>
          {g && <Btn variant="ghost" onClick={() => { setPrintedAt(new Date().toLocaleString("en-GB")); setTimeout(() => window.print(), 50); }} data-testid="button-print"><Printer className="size-4" />طباعة الكشف</Btn>}
        </div>
      </div>
      {!g ? <Empty title="المزارع غير موجود في هذا الموسم" body={`لا يوجد سجل رسمي لهذا المزارع في موسم ${r.season}.`} href="/payments" cta="العودة للتقرير" /> : (
        <article className="print-receipt print-long rise space-y-5 rounded-2xl border bg-card p-5 md:p-7" data-testid="statement">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
            <div><div className="text-xs text-muted-foreground">كشف حساب المزارع — الموسم {r.season}</div>
              <h1 className="font-display text-2xl">{g.name}</h1><div className="text-sm text-muted-foreground">{g.village ?? ""}</div></div>
            <div className="text-end text-xs"><StatusPill s={g.status} />{g.paidDate && <div className="num mt-1">تاريخ الدفع: {g.paidDate}</div>}
              <div className="mt-1">نطاق التسليمات: <RangeLine r={r} /></div><div className="print-only num mt-1">طُبع: {printedAt}</div></div>
          </header>

          {focusId && <div className="no-print rounded-lg border border-primary/25 bg-accent/50 p-3 text-sm" data-testid="trace-focus-note">
            {!focused ? <>التسليم #{focusId} غير موجود في كشف هذا المزارع لموسم {r.season}. جرّب موسماً آخر.</>
              : focused.grade == null ? <>استكمال سجل التسليم #{focused.id} من قسم «تسليمات تحتاج مراجعة» أدناه.{focused.legible !== true && " ملاحظة: هذا الإجراء لا يغيّر حالة مقروئية السجل الورقي؛ سيبقى السجل غير مكتمل للتتبع ما لم تكن المقروئية مسجلة."}</>
              : focused.legible !== true ? <>درجة الجودة مسجلة للتسليم #{focused.id}، لكن السجل الورقي {focused.legible === false ? "غير مقروء" : "مقروئيته غير مسجلة"}. هذا المسار لا يغيّر المقروئية، لذا يبقى سجل التتبع غير مكتمل.</>
              : <>التسليم #{focused.id} مسجّل بدرجة جودة ومقيّم؛ لا حاجة لاستكمال من هنا.</>}
          </div>}
          {g.incomplete && <div className="rounded-lg bg-[hsl(48_90%_90%)] p-3 text-sm text-[hsl(35_70%_25%)]"><b>سجلات غير مكتملة.</b> بعض تسليمات هذا المزارع تنقصها بيانات.</div>}
          {(g.paymentReview || missing.length > 0) && <div className="flex gap-2 rounded-lg bg-[hsl(36_60%_93%)] p-3 text-sm text-[hsl(30_60%_28%)]"><AlertTriangle className="mt-0.5 size-4 shrink-0" />قد تحتاج الدفعة إلى مراجعة. استكمال درجات الجودة لا يغيّر المبلغ الرسمي تلقائياً.</div>}

          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[["الوزن الإجمالي", kgv(g.grossWeightKg)], ["الحصة الرسمية", kgv(g.shareKg)], ["الفرق", g.differenceKg == null ? "—" : `${fmt(g.differenceKg)} كغ`], ["المبلغ الرسمي", ils(g.amountIls)]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-muted/60 p-3"><div className="text-xs text-muted-foreground">{k}</div><div className="num font-display text-lg">{v}</div></div>))}
          </section>
          {g.paymentId != null ? <PaymentDisputePanel key={g.paymentId} paymentId={g.paymentId} /> : <p className="text-sm text-muted-foreground">لا توجد دفعة رسمية مسجلة لهذا المزارع في الموسم؛ لا يمكن تسجيل اعتراض قبل وجود دفعة.</p>}
          <p className="text-sm text-muted-foreground">{diffText(g)}{SHOW_DERIVED_RATE && <> السعر الضمني {rate(g.impliedRate)} — للعلم فقط وليس قاعدة تسعير.</>}</p>
          <div><div className="mb-1 text-xs text-muted-foreground">توزيع درجات الجودة</div><Breakdown g={g} /><GradeHelper className="mt-1" /></div>

          {missing.length > 0 && (
            <section className="rounded-xl border border-[hsl(45_80%_70%)] bg-[hsl(48_90%_94%)] p-4">
              <h2 className="font-display text-base text-[hsl(35_70%_25%)]">تسليمات تحتاج مراجعة ({missing.length})</h2><GradeHelper />
              <ul className="mt-2 space-y-3">{missing.map((d) => (
                <li key={d.id} id={`review-delivery-${d.id}`} tabIndex={-1} className="text-sm"><span className="num">#{d.id} · {d.date ?? "تاريخ غير مسجل"} · {kgv(d.weightKg)}</span> — درجة الجودة <GradeDisplay grade={d.grade} />{d.notes ? ` — ${d.notes}` : ""}
                  {canFill ? <GradeFill d={d} r={r} /> : <div className="no-print text-xs text-muted-foreground">استكمال درجة الجودة يتطلب صلاحية التقييم أو تعديل التسليمات.</div>}</li>))}</ul>
            </section>)}

          <section><h2 className="font-display mb-2 text-base">جميع التسليمات المصدر ({g.deliveries.length})</h2><p className="mb-2 text-xs text-muted-foreground">درجة الجودة: <span dir="ltr">{GRADE_HELPER}</span></p>
            <p className="mb-2 text-xs text-muted-foreground">{DELIVERY_VALUE_NOTE}</p>
            <Table head={["الرقم", "التاريخ", "الوزن", "درجة الجودة", "المقيّم", "قيمة التسليم (شيكل)", "ملاحظات", "الشحن"]}>
              {g.deliveries.map((d) => (
                <tr key={d.id} id={`delivery-${d.id}`} tabIndex={-1} className={`align-top outline-none ${String(d.id) === focusId ? "ring-2 ring-inset ring-primary" : ""} ${d.grade == null || d.grade.trim() === "" ? "bg-[hsl(48_90%_94%)]" : ""}`} data-testid={`row-delivery-${d.id}`}>
                  <td className="num px-3 py-2">#{d.id}</td><td className="num px-3 py-2">{d.date ?? "غير مسجل"}</td><td className="num px-3 py-2">{kgv(d.weightKg)}</td>
                  <td className="px-3 py-2"><GradeDisplay grade={d.grade} />
                    {d.gradeCompletedAt && <div className="num text-[11px] text-muted-foreground">استُكملت {dt(d.gradeCompletedAt)}{d.gradeRecordedBy ? ` — ${d.gradeRecordedBy}` : ""}</div>}</td>
                  <td className="px-3 py-2">{d.graderName ?? "—"}</td>
                  <td className="px-3 py-2"><DeliveryValueEditor deliveryId={String(d.id)} value={d.deliveryValueIls} /></td>
                  <td className="px-3 py-2 text-xs">{d.notes ?? "—"}{d.legible === false && <div className="text-muted-foreground">السجل الورقي غير مقروء</div>}</td>
                  <td className="px-3 py-2">{d.unshipped ? <span className="whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[11px]">غير مشحونة بعد</span> : "—"}</td>
                </tr>))}
            </Table></section>
        </article>)}
    </div>
  );
}

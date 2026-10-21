import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { ArrowRight, Check, Printer, Search, Send, Pencil, AlertTriangle, Plus, X } from "lucide-react";
import { useTrace, can, kg, dt, isLegacy, known, UNKNOWN, actionLabel, type XDelivery, type XState } from "@/lib/trace";
import { PageHead, Panel, Empty, Btn, Historical, Status, Unknown, inputCls, GradeDisplay, GradeHelper, GRADE_HELPER, gradeText } from "@/components/trace-ui";
import { DeliveryValueEditor } from "@/components/delivery-value";
import { DELIVERY_VALUE_NOTE, deliveryValueText, normalizeDeliveryValue, parseDeliveryValue } from "@/lib/delivery-value";

const q = (d: XDelivery) => d;

/* ---------- helpers ---------- */
const AR_DIGITS: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٫": ".", "،": ".", ",": "." };
export const normDigits = (v: string) => v.replace(/[٠-٩۰-۹٫،,]/g, (c) => AR_DIGITS[c] ?? c).trim();
export const normAr = (v: string) =>
  v.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ئ/g, "ي").replace(/ؤ/g, "و").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const pad = (n: number) => String(n).padStart(2, "0");
const localNow = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const isoToLocal = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? localNow() : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtLocal = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }); };
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function gradesOf(s: XState) {
  const set = new Set<string>();
  for (const d of s.deliveries) { const x = q(d); [x.recordedGrade, x.legacyGrade, ...x.evaluations.map((e) => e.grade)].forEach((g) => g && g.trim() && set.add(g.trim())); }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
}
export function gradersOf(s: XState) {
  const set = new Set<string>();
  for (const d of s.deliveries) { const x = q(d); [x.graderName, x.legacyGrader, ...x.evaluations.map((e) => e.actor)].forEach((g) => g && g.trim() && set.add(g.trim())); }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
}
const isQuickEditable = (s: XState, d: XDelivery) =>
  !isLegacy(d) && !!q(d).receivedAt && d.status === "received" && d.evaluations.length === 0 && !d.approvedAt &&
  !s.shipments.some((sh) => sh.lines.some((l) => l.deliveryId === d.id));

/* ---------- grower picker ---------- */
function GrowerPicker({ value, onChange, error }: { value: string; onChange: (id: string) => void; error?: string }) {
  const { state: s } = useTrace();
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(!value);
  const chosen = s.growers.find((g) => g.id === value);
  const results = useMemo(() => {
    const n = normAr(term);
    const list = s.growers.filter((g) => !n || normAr(`${g.name} ${g.village ?? ""}`).includes(n));
    return list.slice(0, 40);
  }, [s.growers, term]);
  if (chosen && !open) return (
    <button type="button" onClick={() => { setOpen(true); setTerm(""); }} className="flex w-full items-center justify-between rounded-xl border-2 border-primary bg-primary/5 px-4 py-4 text-right" data-testid="button-change-grower">
      <span><span className="block font-display text-2xl font-bold">{chosen.name}</span><span className="text-sm text-muted-foreground">{known(chosen.village)}{isLegacy(chosen) && " · سجل تاريخي"}</span></span>
      <span className="text-sm text-primary">تغيير</span>
    </button>);
  return (
    <div>
      <div className="relative">
        <Search className="absolute right-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <input autoFocus={!value} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="اكتب اسم المزارع أو القرية" aria-label="بحث عن مزارع"
          className={inputCls + " h-14 pr-12 text-lg" + (error ? " border-destructive" : "")} data-testid="input-grower-search" />
      </div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
      <ul className="mt-2 max-h-72 divide-y overflow-y-auto rounded-xl border bg-card">
        {results.length === 0 ? <li className="p-4 text-sm text-muted-foreground">لا مزارع بهذا الاسم.</li> : results.map((g) => (
          <li key={g.id}><button type="button" onClick={() => { onChange(g.id); setOpen(false); }} className="flex min-h-14 w-full items-center justify-between px-4 py-3 text-right hover:bg-secondary active:bg-secondary" data-testid={`option-grower-${g.id}`}>
            <span className="text-lg font-semibold">{g.name}</span><span className="text-sm text-muted-foreground">{known(g.village)}{isLegacy(g) && " · تاريخي"}</span>
          </button></li>))}
      </ul>
      {chosen && <button type="button" onClick={() => setOpen(false)} className="mt-2 text-sm text-muted-foreground">إبقاء {chosen.name}</button>}
    </div>);
}

/* ---------- quick form (create + edit) ---------- */
type Form = { growerId: string; weight: string; grade: string; grader: string; at: string; notes: string; crop: string; reason: string; deliveryValue: string };
const blank = (): Form => ({ growerId: "", weight: "", grade: "", grader: "", at: localNow(), notes: "", crop: "", reason: "", deliveryValue: "" });

function QuickForm({ edit, onSaved, onCancel }: { edit?: XDelivery; onSaved: (d: XDelivery) => void; onCancel?: () => void }) {
  const { state: s, run, pending } = useTrace();
  const init = (): Form => edit ? { growerId: edit.growerId, weight: String(edit.weight), grade: q(edit).recordedGrade ?? "", grader: q(edit).graderName ?? "", at: isoToLocal(q(edit).receivedAt ?? ""), notes: q(edit).notes ?? "", crop: edit.crop ?? "", reason: "", deliveryValue: edit.deliveryValueIls == null ? "" : String(edit.deliveryValueIls) } : blank();
  const [f, setF] = useState<Form>(init);
  const [err, setErr] = useState<Record<string, string>>({});
  const [ack, setAck] = useState(false);
  const busy = useRef(false);
  const intakeReference = useRef(crypto.randomUUID());
  const grades = useMemo(() => gradesOf(s), [s]);
  const graders = useMemo(() => gradersOf(s), [s]);
  const set = (p: Partial<Form>) => setF((o) => ({ ...o, ...p }));
  const w = Number(f.weight);
  const med = useMemo(() => median(s.deliveries.filter((d) => d.growerId === f.growerId && d.id !== edit?.id && d.weight != null && d.weight > 0).map((d) => d.weight)), [s.deliveries, f.growerId, edit?.id]);
  const outlier = med > 0 && w > med * 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy.current || pending) return;
    const er: Record<string, string> = {};
    if (!f.growerId) er.growerId = "اختر المزارع";
    if (!(w > 0) || w > 1e7 || !/^\d+(\.\d{1,2})?$/.test(f.weight)) er.weight = "أدخل وزنًا موجبًا حتى ١٠٬٠٠٠٬٠٠٠ كغ، بخانتين عشريتين كحد أقصى";
    if (!f.grade) er.grade = "اختر درجة الجودة";
    if (!f.grader) er.grader = "اختر المقيّم";
    const at = new Date(f.at);
    if (!f.at || isNaN(+at)) er.at = "وقت غير صالح";
    if (edit && !f.reason.trim()) er.reason = "سبب التصحيح مطلوب";
    if (f.notes.length > 500) er.notes = "الملاحظات 500 حرف كحد أقصى";
    const manualValue = parseDeliveryValue(f.deliveryValue);
    if (!manualValue.valid) er.deliveryValue = manualValue.error;
    if (+at > Date.now() + 5 * 60000) er.at = "لا يمكن أن يكون الوقت في المستقبل";
    if (outlier && !ack) er.ack = "أكّد الوزن غير المعتاد أولاً";
    setErr(er); if (Object.keys(er).length || !manualValue.valid) return;
    busy.current = true;
    try {
      const payload = { growerId: f.growerId, weight: w, date: f.at.slice(0, 10), crop: f.crop.trim(), recordedGrade: f.grade, graderName: f.grader, receivedAt: at.toISOString(), notes: f.notes.trim(), deliveryValueIls: manualValue.value };
      if (edit) {
        const up = await run("editDelivery", { ...payload, deliveryId: edit.id, reason: f.reason.trim() });
        if (up) onSaved(up.deliveries.find((d) => d.id === edit.id) ?? edit);
      } else {
        const up = await run("addDelivery", { ...payload, intakeReference: intakeReference.current });
        if (up) {
          const nd = up.deliveries.find((d) => d.intakeReference === intakeReference.current);
          if (nd) onSaved(nd);
          else setErr({ save: "تم الحفظ، لكن تعذر عرض الإيصال. راجع آخر التسليمات قبل إدخاله مجددًا." });
        }
      }
    } finally { busy.current = false; }
  }

  const label = "mb-2 block text-base font-bold";
  return (
    <form onSubmit={submit} noValidate className="space-y-6" data-testid="form-quick-delivery">
      <div><span className={label}>المزارع</span><GrowerPicker value={f.growerId} onChange={(id) => { set({ growerId: id }); setAck(false); }} error={err.growerId} /></div>
      <div>
        <label htmlFor="q-weight" className={label}>الوزن (كغ)</label>
        <input id="q-weight" dir="ltr" inputMode="decimal" autoComplete="off" value={f.weight} onChange={(e) => { set({ weight: normDigits(e.target.value) }); setAck(false); }}
          className={inputCls + " h-20 text-center font-display text-5xl font-bold tracking-wide" + (err.weight ? " border-destructive" : "")} placeholder="0.00" data-testid="input-quick-weight" />
        {err.weight && <p className="mt-1 text-sm text-destructive">{err.weight}</p>}
        {outlier && (
          <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-[hsl(32_80%_50%)] bg-[hsl(40_90%_94%)] p-4 text-[hsl(28_70%_25%)]" data-testid="warning-weight-outlier">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <span className="flex-1 text-sm">الوزن أكبر من ثلاثة أضعاف الوسيط المعتاد لهذا المزارع ({kg(med)}). تأكد من قراءة الميزان.
              <span className="mt-2 flex items-center gap-2 font-bold"><input type="checkbox" className="size-5" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="checkbox-confirm-weight" />الوزن صحيح، احفظه</span>
              {err.ack && <span className="block text-destructive">{err.ack}</span>}</span>
          </label>)}
      </div>
      <div>
        <span className={label}>درجة الجودة<GradeHelper /></span>
        {grades.length === 0 ? <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground" data-testid="empty-grades">لا توجد درجات جودة مسجلة في السجلات بعد. لا يمكن الحفظ دون درجة جودة مسجلة سابقاً — اطلب من الإدارة تسجيلها.</p> :
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{grades.map((g) => (
            <button key={g} type="button" onClick={() => set({ grade: g })} aria-pressed={f.grade === g}
              className={"min-h-16 rounded-xl border-2 px-3 text-xl font-bold transition active:scale-[.97] " + (f.grade === g ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/50")} data-testid={`button-grade-${g}`}>{g}</button>))}</div>}
        {err.grade && <p className="mt-1 text-sm text-destructive">{err.grade}</p>}
      </div>
      <div>
        <label htmlFor="q-grader" className={label}>المقيّم</label>
        {graders.length === 0 ? <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground" data-testid="empty-graders">لا يوجد مقيّمون في السجلات بعد.</p> :
          <select id="q-grader" value={f.grader} onChange={(e) => set({ grader: e.target.value })} className={inputCls + " h-14 text-lg" + (err.grader ? " border-destructive" : "")} data-testid="select-quick-grader">
            <option value="">اختر المقيّم</option>{graders.map((g) => <option key={g} value={g}>{g}</option>)}</select>}
        {err.grader && <p className="mt-1 text-sm text-destructive">{err.grader}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="q-at" className={label}>وقت الاستلام</label>
          <input id="q-at" type="datetime-local" required max={localNow()} value={f.at} onChange={(e) => set({ at: e.target.value })} className={inputCls + " h-12"} data-testid="input-quick-at" />
          {err.at && <p className="mt-1 text-sm text-destructive">{err.at}</p>}</div>
        <div><label htmlFor="q-notes" className={label}>ملاحظات <span className="font-normal text-muted-foreground">(اختياري)</span></label>
          <input id="q-notes" maxLength={500} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className={inputCls + " h-12"} data-testid="input-quick-notes" />
          {err.notes && <p className="mt-1 text-sm text-destructive">{err.notes}</p>}</div>
      </div>
      <div>
        <label htmlFor="q-crop" className={label}>اسم المحصول <span className="font-normal text-muted-foreground">(اختياري)</span></label>
        <input id="q-crop" value={f.crop} onChange={(e) => set({ crop: e.target.value })} className={inputCls + " h-12"} data-testid="input-quick-crop" />
      </div>
      <div>
        <label htmlFor="q-value" className={label}>قيمة هذا التسليم (شيكل) <span className="font-normal text-muted-foreground">(اختياري)</span></label>
        <input id="q-value" inputMode="decimal" dir="ltr" maxLength={24} value={f.deliveryValue}
          onChange={e => set({ deliveryValue: normalizeDeliveryValue(e.target.value) })}
          aria-describedby="q-value-hint" className={inputCls + " h-14 text-xl"} data-testid="input-quick-value" />
        <p id="q-value-hint" className="mt-1 text-sm text-muted-foreground">{DELIVERY_VALUE_NOTE} اتركها فارغة إن لم تكن معروفة.</p>
        {err.deliveryValue && <p className="mt-1 text-sm text-destructive" role="alert">{err.deliveryValue}</p>}
      </div>
      {edit && <div><label htmlFor="q-reason" className={label}>سبب التصحيح <span className="font-normal text-destructive">(مطلوب)</span></label>
        <p className="mb-2 text-sm text-muted-foreground">يُحفظ السبب في سجل التدقيق مع القيم السابقة والجديدة.</p>
        <textarea id="q-reason" rows={2} required maxLength={500} value={f.reason} onChange={(e) => set({ reason: e.target.value })} className={inputCls + " h-auto py-2"} data-testid="input-quick-reason" />
        {err.reason && <p className="mt-1 text-sm text-destructive">{err.reason}</p>}</div>}
      <div className="flex gap-3">
        <button type="submit" disabled={pending || (!edit && grades.length === 0)} className="h-16 flex-1 rounded-xl bg-primary font-display text-2xl font-bold text-primary-foreground shadow-sm transition active:scale-[.99] disabled:opacity-50" data-testid="button-quick-save">
          {pending ? "جارٍ الحفظ" : "حفظ"}</button>
        {onCancel && <Btn type="button" variant="ghost" onClick={onCancel} className="h-16"><X className="size-4" />إلغاء</Btn>}
      </div>
      {err.save && <p role="alert" className="text-destructive">{err.save}</p>}
    </form>);
}

/* ---------- intake page ---------- */
export function QuickDeliveries() {
  const { state: s } = useTrace();
  const [saved, setSaved] = useState<XDelivery | null>(null);
  const [formKey, setFormKey] = useState(0);
  const allowed = can(s.currentUser, "deliveries.create");
  const last = useMemo(() => [...s.deliveries].sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true })).slice(0, 10), [s.deliveries]);
  const gname = (id: string) => s.growers.find((g) => g.id === id)?.name ?? UNKNOWN;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead kicker="الميزان" title="تسليم المحصول" sub="مزارع، وزن، درجة الجودة، مقيّم، ثم حفظ." />
      {allowed && (
        <Panel>
          {s.growers.length === 0 ? <Empty title="سجّل مزارعاً أولاً" body="لا يمكن استلام توريد دون مزارع." href="/growers" cta="إلى المزارعين" /> :
            saved ? (
              <div className="py-4 text-center" data-testid="panel-saved">
                <div className="mx-auto grid size-16 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-9" /></div>
                <h2 className="mt-3 font-display text-2xl font-bold">تم الحفظ</h2>
                <p className="mt-1 text-lg"><span className="num font-bold">{saved.number}</span> · {gname(saved.growerId)} · <span className="num">{kg(saved.weight)}</span></p>
                <p className="mt-2 text-xl font-bold">درجة الجودة: <GradeDisplay grade={saved.recordedGrade} /></p><GradeHelper />
                <p className="mt-3 text-lg">قيمة هذا التسليم: <span className="num">{deliveryValueText(saved.deliveryValueIls)}</span></p>
                <p className="text-xs text-muted-foreground">{DELIVERY_VALUE_NOTE}</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <button onClick={() => { setSaved(null); setFormKey((k) => k + 1); }} className="h-16 rounded-xl bg-primary font-display text-xl font-bold text-primary-foreground" data-testid="button-new-delivery"><Plus className="mr-1 inline size-5" />تسليم جديد</button>
                  <Link href={`/deliveries/${saved.id}/receipt`} className="grid h-16 place-items-center rounded-xl border-2 border-primary font-display text-xl font-bold text-primary" data-testid="link-saved-receipt">الإيصال</Link>
                </div>
              </div>
            ) : <QuickForm key={formKey} onSaved={setSaved} />}
        </Panel>)}
      <Panel title="آخر ١٠ تسليمات" className="mt-6">
        <p className="-mt-2 mb-2 text-xs text-muted-foreground">درجة الجودة: <span dir="ltr">{GRADE_HELPER}</span></p>
        {last.length === 0 ? <Empty title="لا توريدات بعد" body="أول توريد تحفظه يظهر هنا." /> :
          <ul className="divide-y">{last.map((d) => (
            <li key={d.id}><Link href={`/deliveries/${d.id}/receipt`} className="flex min-h-14 items-center justify-between gap-3 py-3 hover:bg-secondary/50" data-testid={`row-recent-${d.id}`}>
              <span><span className="num font-bold">{d.number}</span> · {gname(d.growerId)}<span className="block text-xs text-muted-foreground">{q(d).receivedAt ? fmtLocal(q(d).receivedAt!) : known(d.date)}{" · "}<GradeDisplay grade={q(d).recordedGrade} /></span></span>
              <span className="num flex items-center gap-2">{d.weight != null ? kg(d.weight) : <Unknown />}{isLegacy(d) && <Historical />}</span>
            </Link></li>))}</ul>}
      </Panel>
    </div>);
}

/* ---------- receipt ---------- */
export function DeliveryReceipt() {
  const { id } = useParams();
  const { state: s } = useTrace();
  const [editing, setEditing] = useState(false);
  const d = s.deliveries.find((x) => x.id === id);
  if (!d) return <Empty title="التوريد غير موجود" body="ربما الرابط غير صحيح." href="/deliveries" cta="عودة" />;
  const x = q(d);
  const grower = s.growers.find((g) => g.id === d.growerId);
  const grade = x.recordedGrade || x.legacyGrade || (d.evaluations.length ? d.evaluations[d.evaluations.length - 1].grade : "");
  const grader = x.graderName || x.legacyGrader || "";
  const when = x.receivedAt ? fmtLocal(x.receivedAt) : known(d.date);
  const editable = isQuickEditable(s, d) && can(s.currentUser, "deliveries.edit");
  const audit = can(s.currentUser, "admin") ? (s.audit ?? []).filter((a) => a.entityId === d.id && ["addDelivery", "editDelivery", "setDeliveryValue", "evaluate", "approveDelivery"].includes(a.action)) : [];
  const text = [`إيصال توريد ${d.number}`, `المزارع: ${grower?.name ?? UNKNOWN}`, `التاريخ: ${when}`, `الوزن: ${d.weight != null ? kg(d.weight) : UNKNOWN}`, `درجة الجودة: ${gradeText(grade)} (${GRADE_HELPER})`, `قيمة هذا التسليم: ${deliveryValueText(d.deliveryValueIls)}`, DELIVERY_VALUE_NOTE].join("\n");
  const row = (k: string, v: ReactNode) => <div className="flex items-baseline justify-between gap-4 border-b border-dashed py-3"><dt className="text-muted-foreground">{k}</dt><dd className="text-left text-lg font-bold">{v}</dd></div>;
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/deliveries" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="size-4" />تسجيل توريد</Link>
      {editing ? (
        <Panel title={`تصحيح ${d.number}`}><QuickForm edit={d} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} /></Panel>
      ) : <>
        <article className="print-receipt rounded-2xl border-2 bg-card p-6" data-testid="receipt">
          <header className="border-b-2 pb-4 text-center">
            <div className="text-sm text-muted-foreground">إيصال استلام</div>
            <h1 className="num font-display text-4xl font-bold">{d.number}</h1>
            {isLegacy(d) ? <div className="mt-2"><Historical /></div> : <div className="mt-2 no-print"><Status s={d.status} /></div>}
          </header>
          <dl className="mt-2">
            {row("المزارع", grower?.name ?? <Unknown />)}
            {row(x.receivedAt ? "التاريخ والوقت" : "التاريخ", <span className="num">{when}</span>)}
            {row("الوزن", <span className="num font-display text-2xl">{d.weight != null ? kg(d.weight) : <Unknown />}</span>)}
            {row("درجة الجودة", <><GradeDisplay grade={grade} /><GradeHelper /></>)}
            {grader && row("المقيّم", grader)}
            {d.crop && row("المحصول", d.crop)}
            {row("قيمة هذا التسليم (شيكل)", <DeliveryValueEditor deliveryId={d.id} value={d.deliveryValueIls} />)}
            {x.notes && row("ملاحظات", <span className="font-normal">{x.notes}</span>)}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">{DELIVERY_VALUE_NOTE}</p>
        </article>
        <div className="no-print mt-4 grid gap-3 sm:grid-cols-2">
          <button onClick={() => window.print()} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-lg font-bold text-primary-foreground" data-testid="button-print"><Printer className="size-5" />طباعة</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-primary px-2 text-base font-bold text-primary" data-testid="link-whatsapp"><Send className="size-5" />مشاركة عبر واتساب</a>
          {editable && <button onClick={() => setEditing(true)} className="flex h-14 items-center justify-center gap-2 rounded-xl border text-lg sm:col-span-2" data-testid="button-edit-receipt"><Pencil className="size-5" />تصحيح البيانات</button>}
          <Link href={`/deliveries/${d.id}`} className="text-center text-sm text-muted-foreground hover:text-primary sm:col-span-2">التفاصيل الكاملة</Link>
        </div>
        {audit.length > 0 && (
          <Panel title="سجل التعديلات" className="no-print mt-6">
            <ol className="space-y-3 text-sm">{audit.map((a) => (
              <li key={a.id} data-testid={`audit-${a.id}`}><b>{actionLabel[a.action] || "تعديل التسليم"}</b> · {a.actor} · <span className="num">{dt(a.at)}</span><div className="text-xs text-muted-foreground">{a.details}</div></li>))}</ol>
          </Panel>)}
      </>}
    </div>);
}

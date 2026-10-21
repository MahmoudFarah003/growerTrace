import { useState, type FormEvent } from "react";
import { Link, useParams } from "wouter";
import { Plus, ArrowRight, Lock, ClipboardCheck, BadgeCheck, Archive, Pencil } from "lucide-react";
import { useTrace, can, kg, money, dt, today, decimals, isDate, accepted, hasAccepted, lastGrade, allocated, round2, isLegacy, known, UNKNOWN, type XDelivery } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, Status, Historical, Unknown, inputCls, GradeDisplay, GradeHelper } from "@/components/trace-ui";
import { LEGACY_TARIFF_ENABLED } from "@/lib/trace";

export { QuickDeliveries as Deliveries, DeliveryReceipt } from "./trace-intake";
export function OldDeliveries() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ growerId: "", crop: "", weight: "", date: today() });
  const [err, setErr] = useState({} as Record<string, string>);
  const [filter, setFilter] = useState("all");
  const allowed = can(s.currentUser, "deliveries.create");
  const crops = Array.from(new Set([...s.deliveries.map((d) => d.crop).filter(Boolean), ...s.prices.map((p) => p.crop)]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    const w = Number(f.weight);
    if (!f.growerId) er.growerId = "اختر المزارع";
    if (!f.crop.trim()) er.crop = "المحصول مطلوب";
    if (!(w > 0) || !decimals(f.weight, 2)) er.weight = "وزن موجب بخانتين عشريتين كحد أقصى";
    if (!isDate(f.date)) er.date = "تاريخ بصيغة YYYY-MM-DD";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("addDelivery", { growerId: f.growerId, crop: f.crop.trim(), weight: w, date: f.date })) setF({ ...f, weight: "" });
  }
  const list = [...s.deliveries].reverse().filter((d) => filter === "all" || (filter === "legacy" ? isLegacy(d) : !isLegacy(d) && d.status === filter));

  return (
    <div>
      <PageHead kicker="الميزان" title="التوريدات" sub="استلام ← تقييم ← اعتماد بسعر. بعد الاعتماد يُقفل السجل نهائياً." />
      <div className="grid gap-6 lg:grid-cols-3">
        {allowed && (
          <Panel title="استلام توريد">
            {s.growers.length === 0 ? <Empty title="سجّل مزارعاً أولاً" body="لا يمكن استلام توريد دون مزارع." href="/growers" cta="إلى المزارعين" /> :
            <form onSubmit={submit} className="space-y-3" noValidate>
              <Field id="d-grower" label="المزارع" error={err.growerId}>
                <select id="d-grower" className={inputCls} value={f.growerId} onChange={(e) => setF({ ...f, growerId: e.target.value })} data-testid="select-delivery-grower">
                  <option value="">— اختر —</option>{s.growers.filter((g) => !isLegacy(g)).map((g) => <option key={g.id} value={g.id}>{g.name} · {g.village}</option>)}
                </select></Field>
              <Field id="d-crop" label="المحصول" error={err.crop}><input id="d-crop" list="crops" className={inputCls} value={f.crop} onChange={(e) => setF({ ...f, crop: e.target.value })} data-testid="input-delivery-crop" /><datalist id="crops">{crops.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field id="d-weight" label="الوزن القائم (كغ)" error={err.weight}><input id="d-weight" dir="ltr" inputMode="decimal" className={inputCls} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} data-testid="input-delivery-weight" /></Field>
              <Field id="d-date" label="تاريخ الاستلام" error={err.date}><input id="d-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-delivery-date" /></Field>
              <Btn type="submit" disabled={pending} className="w-full" data-testid="button-add-delivery"><Plus className="size-4" />تسجيل الاستلام</Btn>
            </form>}
          </Panel>
        )}
        <Panel title={`السجل (${s.deliveries.length})`} className={allowed ? "lg:col-span-2" : "lg:col-span-3"}
          aside={<select aria-label="تصفية الحالة" className={inputCls + " h-9 w-36"} value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="select-filter-status">
            <option value="all">كل الحالات</option><option value="received">مُستلمة</option><option value="evaluated">مُقيّمة</option><option value="approved">معتمدة</option><option value="legacy">تاريخية</option></select>}>
          {s.deliveries.length === 0 ? <Empty title="لا توريدات بعد" body="أول توريد يُسجّل هنا ثم يُحال للمقيّم." /> :
            <Table head={["الرقم", "المزارع", "المحصول", "القائم", "المقبول", "الحالة", ""]}>
              {list.map((d) => (
                <tr key={d.id} data-testid={`row-delivery-${d.id}`}>
                  <td className="num px-3 py-2.5 font-medium">{d.number}<div className="text-xs text-muted-foreground">{known(d.date)}</div></td>
                  <td className="px-3">{s.growers.find((g) => g.id === d.growerId)?.name ?? "—"}</td><td className="px-3">{known(d.crop)}<span className="text-muted-foreground"> · <GradeDisplay grade={lastGrade(d)} />{lastGrade(d) && isLegacy(d) ? " (أصلية)" : ""}</span></td>
                  <td className="num px-3">{d.weight != null ? kg(d.weight) : <Unknown />}</td><td className="num px-3">{isLegacy(d) ? <Unknown /> : hasAccepted(d) ? kg(accepted(d)) : "—"}</td>
                  <td className="px-3">{isLegacy(d) ? <Historical /> : <Status s={d.status} />}</td>
                  <td className="px-3"><Link href={`/deliveries/${d.id}`} className="text-primary hover:underline" data-testid={`link-delivery-${d.id}`}>التفاصيل</Link></td>
                </tr>))}
            </Table>}
        </Panel>
      </div>
    </div>
  );
}

export function DeliveryDetail() {
  const { id } = useParams();
  const { state: s, run, pending } = useTrace();
  const d = s.deliveries.find((x) => x.id === id);
  const [ev, setEv] = useState({ grade: "", acceptedWeight: "", reason: "" });
  const [evErr, setEvErr] = useState({} as Record<string, string>);
  const [priceId, setPriceId] = useState("");
  const [confirm, setConfirm] = useState(false);
  if (!d) return <Empty title="التوريد غير موجود" body="ربما الرابط غير صحيح." href="/deliveries" cta="عودة للتوريدات" />;
  const grower = s.growers.find((g) => g.id === d.growerId);
  const legacy = isLegacy(d);
  const grade = lastGrade(d);
  const prices = legacy ? [] : s.prices.filter((p) => p.crop === d.crop && p.grade === grade && p.effectiveFrom <= d.date);
  const chosen = prices.find((p) => p.id === priceId);
  const ships = s.shipments.filter((sh) => sh.lines.some((l) => l.deliveryId === d.id));
  const payments = s.payments.filter((p) => p.growerId === d.growerId && !isLegacy(p));
  const oldPayments = s.payments.filter((p) => p.growerId === d.growerId && isLegacy(p));
  const grades = Array.from(new Set(s.prices.filter((p) => p.crop === d.crop).map((p) => p.grade)));
  const isRevision = d.evaluations.length > 0;

  async function evaluate(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}; const w = Number(ev.acceptedWeight);
    if (!ev.grade.trim()) er.grade = "درجة الجودة مطلوبة";
    if (!(w > 0) || ev.acceptedWeight === "" || !decimals(ev.acceptedWeight, 3) || w > d!.weight) er.acceptedWeight = `وزن موجب حتى ${d!.weight} بثلاث خانات عشرية كحد أقصى`;
    if (isRevision && !ev.reason.trim()) er.reason = "سبب المراجعة مطلوب";
    setEvErr(er); if (Object.keys(er).length) return;
    if (await run("evaluate", { deliveryId: d!.id, grade: ev.grade.trim(), acceptedWeight: w, reason: ev.reason.trim() })) setEv({ grade: "", acceptedWeight: "", reason: "" });
  }
  async function approve() {
    if (await run("approveDelivery", { deliveryId: d!.id, priceId })) { setConfirm(false); setPriceId(""); }
  }

  return (
    <div>
      <Link href="/deliveries" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="size-4" />التوريدات</Link>
      <PageHead kicker={`${grower?.name ?? ""} · ${grower?.village ?? ""}`} title={`توريد ${d.number}`} sub={legacy ? `${known(d.crop)} — سجل تاريخي من الجداول القديمة، للقراءة فقط.` : `${d.crop} — استُلم ${d.date} بواسطة ${d.createdBy}`} action={legacy ? <Historical /> : <Status s={d.status} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="الأوزان">
            <dl className="num grid grid-cols-3 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">القائم</dt><dd className="font-display text-xl">{d.weight != null ? kg(d.weight) : <Unknown />}</dd></div>
              <div><dt className="text-xs text-muted-foreground">المقبول</dt><dd className="font-display text-xl">{legacy ? <Unknown /> : hasAccepted(d) ? kg(accepted(d)) : "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">مخصّص لشحنات</dt><dd className="font-display text-xl">{ships.some((sh) => sh.lines.some((l) => l.deliveryId === d.id && l.allocationUnknown)) ? <Unknown /> : kg(allocated(s, d.id))}</dd></div>
            </dl>
            {legacy && <p className="mt-3 text-xs text-muted-foreground">تاريخ الاستلام: {known(d.date)} · المحصول: {known(d.crop)} — الوزن المقبول لم يُسجّل في النظام القديم.</p>}
          </Panel>
          {legacy && (
            <Panel title="القرار الأصلي الموثّق">
              <div className="rounded-lg border border-dashed border-[hsl(30_50%_45%)] bg-[hsl(36_60%_94%)] p-4 text-sm">
                <div className="flex items-center gap-2 font-medium text-[hsl(30_60%_28%)]"><Archive className="size-4" />درجة جودة سُجّلت في النظام القديم — ليست تقييماً جديداً</div>
                <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div><dt className="text-xs text-muted-foreground">درجة الجودة الأصلية</dt><dd className="font-display text-lg"><GradeDisplay grade={d.legacyGrade} /><GradeHelper /></dd></div>
                  <div><dt className="text-xs text-muted-foreground">المقيّم الأصلي</dt><dd>{d.legacyGrader || <Unknown />}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">السجل الورقي مقروء</dt><dd>{d.legible === true ? "نعم" : d.legible === false ? "لا — قراءة غير مؤكدة" : <Unknown />}</dd></div>
                </dl>
                <div className="mt-3 text-xs"><span className="text-muted-foreground">ملاحظات أصلية: </span>{d.legacyNotes || "—"}</div>
                <p className="mt-3 text-xs text-muted-foreground">وقت التقييم والوزن المقبول وحالة الاعتماد: {UNKNOWN}. لا يمكن تقييم أو اعتماد هذا السجل.</p>
              </div>
            </Panel>
          )}
          {!legacy && <>
          <Panel title="سجل التقييم">
            <GradeHelper />
            {d.evaluations.length === 0 ? <p className="text-sm text-muted-foreground">لم يُقيّم بعد.</p> :
              <ol className="relative space-y-4 border-r-2 border-primary/15 pr-4">{d.evaluations.map((x, i) => (
                <li key={i} className="relative" data-testid={`evaluation-${i}`}>
                  <span className="absolute -right-[23px] top-1 size-3 rounded-full border-2 border-card bg-primary" />
                  <div className="text-sm"><b><GradeDisplay grade={x.grade} /></b> · <span className="num">{kg(x.acceptedWeight)}</span> {i > 0 && <span className="text-xs text-primary">(مراجعة)</span>}</div>
                  <div className="text-xs text-muted-foreground">{x.actor} · {dt(x.at)}{x.reason && <> — {x.reason}</>}</div>
                </li>))}</ol>}
          </Panel>
          {LEGACY_TARIFF_ENABLED && can(s.currentUser, "finance", "approval") && <Panel title="التسعير والاعتماد">
            {d.status === "approved" ? (
              <div className="rounded-lg bg-secondary/50 p-4 text-sm">
                <div className="flex items-center gap-2 font-medium"><Lock className="size-4" />لقطة سعر ثابتة لا تتغير</div>
                <div className="num mt-2">{kg(accepted(d))} × {money(d.unitPrice ?? 0, d.currency ?? "")} = <b className="font-display text-lg">{money(d.amount ?? 0, d.currency ?? "")}</b></div>
                <div className="mt-1 text-xs text-muted-foreground">اعتمده {d.approvedBy} في {dt(d.approvedAt ?? "")}</div>
              </div>
            ) : <p className="text-sm text-muted-foreground">لم يُعتمد بعد. الاعتماد يثبت السعر وينشئ مستحق المزارع ويقفل السجل.</p>}
          </Panel>}
          </>}
          <Panel title="الشحنات المرتبطة">
            {ships.length === 0 ? <p className="text-sm text-muted-foreground">لم يُخصّص لأي شحنة.</p> :
              <ul className="divide-y text-sm">{ships.map((sh) => (
                <li key={sh.id} className="flex items-center justify-between py-2"><Link href={`/shipments/${sh.id}`} className="text-primary hover:underline">{sh.number} · {s.buyers?.find((b) => b.id === sh.buyerId)?.name || sh.buyer || UNKNOWN}</Link>
                  <span className="num flex items-center gap-2">{sh.lines.some((l) => l.deliveryId === d.id && l.allocationUnknown) ? <Unknown /> : kg(sh.lines.filter((l) => l.deliveryId === d.id).reduce((a, l) => a + l.weight, 0))} {isLegacy(sh) ? <Historical /> : <Status s={sh.status} />}</span></li>))}</ul>}
          </Panel>
          {!LEGACY_TARIFF_ENABLED && can(s.currentUser, "finance") && <Panel title="الدفعات الرسمية"><Link href={`/payments/${d.growerId}`} className="text-primary hover:underline">عرض الحصة والمبلغ الرسميين للمزارع</Link></Panel>}
          {LEGACY_TARIFF_ENABLED && can(s.currentUser, "finance") && <Panel title={`دفعات المزارع (${payments.length})`} aside={<Link href={`/payments?grower=${d.growerId}`} className="text-xs text-primary hover:underline">كشف الحساب</Link>}>
            {payments.length === 0 ? <p className="text-sm text-muted-foreground">لا دفعات مسجلة لهذا المزارع.</p> :
              <ul className="num divide-y text-sm">{payments.map((p) => <li key={p.id} className="flex justify-between py-2"><span>{p.date} · {p.method}</span><b>{money(p.amount, p.currency)}</b></li>)}</ul>}
            {oldPayments.length > 0 && (
              <div className="mt-4 border-t pt-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium"><Historical />مواسم سابقة — غير مُسوّاة مع المستحقات الحالية</div>
                <ul className="num divide-y text-sm">{oldPayments.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{p.season || UNKNOWN} · {p.date || UNKNOWN}{p.disputeFlag ? <span className="text-destructive"> · متنازع</span> : null}</span><span>{p.recordedAmount != null ? money(p.recordedAmount, p.currency || "") : <Unknown />} <span className="text-xs text-muted-foreground">{p.paidConfirmed === true ? "مؤكد الدفع" : p.paidConfirmed === false ? "غير مدفوع/غير مؤكد" : ""}</span></span></li>)}</ul>
              </div>)}
          </Panel>}
        </div>
        <div className="space-y-6">
          {(d as { receivedAt?: string }).receivedAt && <Panel title="إيصال الاستلام"><Link href={`/deliveries/${d.id}/receipt`} className="text-primary hover:underline" data-testid="link-receipt">فتح الإيصال (والتصحيح من هناك)</Link></Panel>}
          {!legacy && !(d as { receivedAt?: string }).receivedAt && d.status === "received" && d.evaluations.length === 0 && can(s.currentUser, "deliveries.edit") && <EditDelivery key={d.id + d.weight + d.crop + d.date + d.growerId} d={d} />}
          {!legacy && d.status !== "received" && can(s.currentUser, "deliveries.edit") && (
            <Panel title="التعديل مقفل"><p className="text-sm text-muted-foreground">يمكن تعديل التوريد فقط قبل تقييمه. بعد التقييم أو الاعتماد يبقى السجل كما هو حفاظاً على الأثر.</p></Panel>)}
          {!legacy && d.status !== "approved" && can(s.currentUser, "evaluation") && (
            <Panel title={isRevision ? "مراجعة التقييم" : "تقييم التوريد"}>
              <form onSubmit={evaluate} className="space-y-3" noValidate>
                <Field id="e-grade" label="درجة الجودة" error={evErr.grade} hint="A / B / C — نص حر يجب أن يطابق درجة الجودة في السعر المعتمد"><input id="e-grade" list="grades" className={inputCls} value={ev.grade} onChange={(e) => setEv({ ...ev, grade: e.target.value })} data-testid="input-eval-grade" /><datalist id="grades">{grades.map((g) => <option key={g} value={g} />)}</datalist></Field>
                <Field id="e-w" label="الوزن المقبول (كغ)" error={evErr.acceptedWeight}><input id="e-w" dir="ltr" inputMode="decimal" className={inputCls} value={ev.acceptedWeight} onChange={(e) => setEv({ ...ev, acceptedWeight: e.target.value })} data-testid="input-eval-weight" /></Field>
                <Field id="e-r" label={isRevision ? "سبب المراجعة (مطلوب)" : "ملاحظات"} error={evErr.reason}><textarea id="e-r" rows={3} className={inputCls + " h-auto py-2"} value={ev.reason} onChange={(e) => setEv({ ...ev, reason: e.target.value })} data-testid="input-eval-reason" /></Field>
                <Btn type="submit" disabled={pending} className="w-full" data-testid="button-evaluate"><ClipboardCheck className="size-4" />حفظ التقييم</Btn>
              </form>
            </Panel>
          )}
          {LEGACY_TARIFF_ENABLED && !legacy && d.status === "evaluated" && can(s.currentUser, "approval") && (
            <Panel title="اعتماد بسعر">
              {prices.length === 0 ? <Empty title="لا سعر مطابق" body={`يلزم سعر معتمد لـ ${d.crop} / درجة الجودة ${grade || "غير مصنّفة"} ساري من ${d.date} أو قبله.`} href="/pricing" cta="الأسعار" /> : (
                <div className="space-y-3">
                  <Field id="a-price" label="السعر المطابق">
                    <select id="a-price" className={inputCls} value={priceId} onChange={(e) => { setPriceId(e.target.value); setConfirm(false); }} data-testid="select-approve-price">
                      <option value="">— اختر —</option>{prices.map((p) => <option key={p.id} value={p.id}>{money(p.unitPrice, p.currency)}/كغ · من {p.effectiveFrom}</option>)}
                    </select></Field>
                  {chosen && <div className="num rounded-lg bg-muted p-3 text-sm">{kg(accepted(d))} × {money(chosen.unitPrice, chosen.currency)} = <b>{money(round2(accepted(d) * chosen.unitPrice), chosen.currency)}</b></div>}
                  {chosen && (confirm ? (
                    <div className="space-y-2 rounded-lg border border-primary/30 p-3 text-sm">
                      <p>الاعتماد نهائي: لن يمكن تعديل التقييم أو السعر بعده.</p>
                      <div className="flex gap-2"><Btn onClick={approve} disabled={pending} data-testid="button-confirm-approve"><BadgeCheck className="size-4" />تأكيد الاعتماد</Btn><Btn variant="ghost" onClick={() => setConfirm(false)}>إلغاء</Btn></div>
                    </div>
                  ) : <Btn className="w-full" onClick={() => setConfirm(true)} data-testid="button-approve">اعتماد التوريد</Btn>)}
                </div>)}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function EditDelivery({ d }: { d: XDelivery }) {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ growerId: d.growerId, crop: d.crop, weight: String(d.weight), date: d.date });
  const [err, setErr] = useState({} as Record<string, string>);
  const growers = s.growers.filter((g) => !isLegacy(g));
  const dirty = f.growerId !== d.growerId || f.crop !== d.crop || f.weight !== String(d.weight) || f.date !== d.date;
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}; const w = Number(f.weight);
    if (!f.growerId) er.growerId = "اختر المزارع";
    if (!f.crop.trim()) er.crop = "المحصول مطلوب";
    if (!(w > 0) || !decimals(f.weight, 2)) er.weight = "وزن موجب بخانتين عشريتين كحد أقصى";
    if (!isDate(f.date)) er.date = "تاريخ بصيغة YYYY-MM-DD";
    setErr(er); if (Object.keys(er).length) return;
    await run("editDelivery", { deliveryId: d.id, growerId: f.growerId, crop: f.crop.trim(), weight: w, date: f.date });
  }
  return (
    <Panel title="تصحيح بيانات الاستلام">
      <p className="mb-3 text-xs text-muted-foreground">متاح فقط قبل التقييم. كل تعديل يُسجّل في سجل التدقيق بالقيم السابقة والجديدة.</p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field id="ed-grower" label="المزارع" error={err.growerId}>
          <select id="ed-grower" className={inputCls} value={f.growerId} onChange={(e) => setF({ ...f, growerId: e.target.value })} data-testid="select-edit-delivery-grower">
            {growers.map((g) => <option key={g.id} value={g.id}>{g.name} · {g.village}</option>)}
          </select></Field>
        <Field id="ed-crop" label="المحصول" error={err.crop}><input id="ed-crop" className={inputCls} value={f.crop} onChange={(e) => setF({ ...f, crop: e.target.value })} data-testid="input-edit-delivery-crop" /></Field>
        <Field id="ed-weight" label="الوزن القائم (كغ)" error={err.weight}><input id="ed-weight" dir="ltr" inputMode="decimal" className={inputCls} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} data-testid="input-edit-delivery-weight" /></Field>
        <Field id="ed-date" label="تاريخ الاستلام" error={err.date}><input id="ed-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-edit-delivery-date" /></Field>
        <Btn type="submit" disabled={pending || !dirty} className="w-full" data-testid="button-save-delivery"><Pencil className="size-4" />حفظ التصحيح</Btn>
      </form>
    </Panel>
  );
}

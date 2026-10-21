import { useState, type FormEvent } from "react";
import { Link, useParams } from "wouter";
import { Download, Ship, ArrowRight, ChevronLeft } from "lucide-react";
import { useTrace, can, kg, dt, today, decimals, isDate, remaining, lastGrade, isLegacy, buyersOf, buyerName, linesTotal, known } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, Status, Historical, Unknown, inputCls, GradeDisplay, GRADE_HELPER } from "@/components/trace-ui";

export function Shipments() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ buyerId: "", destination: "", date: today() });
  const [lines, setLines] = useState({} as Record<string, string>);
  const [err, setErr] = useState({} as Record<string, string>);
  const allowed = can(s.currentUser, "shipping");
  const buyers = buyersOf(s);
  const avail = s.deliveries.filter((d) => !isLegacy(d) && d.status === "approved" && remaining(s, d) > 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.buyerId) er.buyer = "اختر المشتري";
    if (!f.destination.trim()) er.destination = "الوجهة مطلوبة";
    if (!isDate(f.date)) er.date = "تاريخ بصيغة YYYY-MM-DD";
    const ls: { deliveryId: string; weight: number }[] = [];
    for (const d of avail) {
      const v = lines[d.id]; if (!v) continue;
      const w = Number(v);
      if (!(w > 0) || !decimals(v, 3) || w > remaining(s, d)) er["l" + d.id] = `حتى ${remaining(s, d)} كغ`;
      else ls.push({ deliveryId: d.id, weight: w });
    }
    if (!ls.length && !Object.keys(er).some((k) => k.startsWith("l"))) er.lines = "خصّص وزناً من توريد واحد على الأقل";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("createShipment", { buyerId: f.buyerId, destination: f.destination.trim(), date: f.date, lines: ls })) { setLines({}); setF({ buyerId: "", destination: "", date: today() }); }
  }

  return (
    <div>
      <Link href="/shipments" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="size-4" />التتبع</Link>
      <PageHead kicker="الأثر حتى المشتري" title="الشحنات" sub="تُبنى من الوزن المقبول المتبقي في التوريدات المعتمدة فقط." />
      {allowed && (
        <Panel title="شحنة جديدة" className="mb-6">
          {avail.length === 0 ? <Empty title="لا أوزان متاحة للشحن" body="تحتاج توريدات معتمدة بوزن مقبول غير مخصّص." href="/deliveries" cta="التوريدات" /> :
          <form onSubmit={submit} noValidate className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Field id="s-buyer" label="المشتري" error={err.buyer} hint={buyers.length === 0 ? "أضف مشترياً من صفحة المشترين" : undefined}><select id="s-buyer" className={inputCls} value={f.buyerId} onChange={(e) => setF({ ...f, buyerId: e.target.value })} data-testid="select-shipment-buyer"><option value="">— اختر —</option>{buyers.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.country}{b.requiresCertification ? " · يشترط شهادة" : ""}</option>)}</select></Field>
              <Field id="s-dest" label="الوجهة" error={err.destination}><input id="s-dest" className={inputCls} value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} data-testid="input-shipment-destination" /></Field>
              <Field id="s-date" label="التاريخ" error={err.date}><input id="s-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-shipment-date" /></Field>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">التخصيص من التوريدات</legend>
              <p className="mb-2 text-xs text-muted-foreground">درجة الجودة: <span dir="ltr">{GRADE_HELPER}</span></p>
              {err.lines && <p role="alert" className="mb-2 text-xs text-destructive">{err.lines}</p>}
              <Table head={["التوريد", "المزارع", "المحصول/درجة الجودة", "المتبقي", "وزن الشحنة (كغ)"]}>
                {avail.map((d) => (
                  <tr key={d.id}><td className="num px-3 py-2">{d.number}</td><td className="px-3">{s.growers.find((g) => g.id === d.growerId)?.name}</td><td className="px-3">{d.crop} · <GradeDisplay grade={lastGrade(d)} /></td><td className="num px-3">{kg(remaining(s, d))}</td>
                    <td className="px-3 py-1.5"><label className="sr-only" htmlFor={"l" + d.id}>وزن {d.number}</label>
                      <div className="flex items-center gap-1"><input id={"l" + d.id} dir="ltr" inputMode="decimal" className={inputCls + " h-9 w-28"} value={lines[d.id] ?? ""} onChange={(e) => setLines({ ...lines, [d.id]: e.target.value })} data-testid={`input-line-${d.id}`} />
                        <button type="button" className="text-xs text-primary hover:underline" onClick={() => setLines({ ...lines, [d.id]: String(remaining(s, d)) })}>الكل</button></div>
                      {err["l" + d.id] && <p role="alert" className="text-xs text-destructive">{err["l" + d.id]}</p>}</td></tr>))}
              </Table>
            </fieldset>
            <Btn type="submit" disabled={pending} data-testid="button-create-shipment"><Ship className="size-4" />إنشاء الشحنة</Btn>
          </form>}
        </Panel>
      )}
      <Panel title={`الشحنات (${s.shipments.length})`}>
        {s.shipments.length === 0 ? <Empty title="لا شحنات بعد" body="أول شحنة تربط المشتري بالمزارعين والقرى من خلال التوريدات." /> :
          <Table head={["الرقم", "المشتري", "الوجهة", "التاريخ", "الوزن", "الحالة", ""]}>
            {[...s.shipments].reverse().map((sh) => (
              <tr key={sh.id} data-testid={`row-shipment-${sh.id}`}><td className="num px-3 py-2.5 font-medium">{sh.number}{isLegacy(sh) && <div><Historical /></div>}</td><td className="px-3">{buyerName(s, sh)}</td><td className="px-3">{known(sh.destination)}</td><td className="num px-3">{known(sh.date)}</td>
                <td className="num px-3">{isLegacy(sh) ? (sh.reportedWeight != null ? <span title="الإجمالي المسجّل">{kg(sh.reportedWeight)} <span className="text-xs text-muted-foreground">(مسجّل)</span></span> : <Unknown />) : linesTotal(sh) != null ? kg(linesTotal(sh) ?? 0) : <Unknown />}</td><td className="px-3">{isLegacy(sh) ? <Unknown /> : <Status s={sh.status} />}</td>
                <td className="px-3"><Link href={`/shipments/${sh.id}`} className="text-primary hover:underline">التفاصيل</Link></td></tr>))}
          </Table>}
      </Panel>
    </div>
  );
}

const flow = ["preparing", "shipped", "delivered"] as const;
const nextLabel: Record<string, string> = { shipped: "تأكيد الشحن", delivered: "تأكيد التسليم" };

export function ShipmentDetail() {
  const { id } = useParams();
  const { state: s, run, pending } = useTrace();
  const sh = s.shipments.find((x) => x.id === id);
  if (!sh) return <Empty title="الشحنة غير موجودة" body="تحقق من الرابط." href="/shipments" cta="الشحنات" />;
  const legacy = isLegacy(sh);
  const buyer = buyersOf(s).find((b) => b.id === sh.buyerId);
  const total = linesTotal(sh);
  const idx = legacy ? -1 : flow.indexOf(sh.status);
  const next = legacy ? undefined : flow[idx + 1];

  return (
    <div>
      <Link href="/shipments/manage" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="size-4" />الشحنات</Link>
      <PageHead kicker={`${known(sh.destination)} · ${known(sh.date)}`} title={`شحنة ${sh.number} إلى ${buyerName(s, sh)}`} sub={legacy ? "سجل تاريخي من الجداول القديمة — للقراءة فقط." : `أنشأها ${sh.actor} في ${dt(sh.at)}`}
        action={can(s.currentUser, "export") && <a href={`/api/growertrace/exports/shipment/${sh.id}`} download className="inline-flex h-10 items-center gap-2 rounded-md border border-primary/25 px-4 text-sm font-medium text-primary hover:bg-accent" data-testid="link-download-shipment"><Download className="size-4" />ملف المشتري CSV</a>} />
      <div className="mb-6 grid gap-6 md:grid-cols-2">
      <Panel title="المشتري">
        {buyer ? <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">الاسم</dt><dd>{buyer.name}</dd></div><div><dt className="text-xs text-muted-foreground">البلد</dt><dd>{buyer.country || "—"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">العقد</dt><dd>{buyer.contractStatus || "—"}</dd></div><div><dt className="text-xs text-muted-foreground">يشترط شهادة</dt><dd>{buyer.requiresCertification ? "نعم" : "لا"}</dd></div>
          <div className="col-span-2"><dt className="text-xs text-muted-foreground">التواصل</dt><dd dir="ltr" className="text-right">{buyer.contactEmail || "—"}</dd></div>
        </dl> : <p className="text-sm">{buyerName(s, sh)} <span className="text-xs text-muted-foreground">(غير مرتبط بسجل مشترٍ)</span></p>}
        <div className="mt-3 text-xs">شهادة مطلوبة لهذه الشحنة: {sh.certificationRequired === true ? <b>نعم</b> : sh.certificationRequired === false ? "لا" : <Unknown />}</div>
      </Panel>
      <Panel title="الأوزان">
        <dl className="num grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">الإجمالي المسجّل</dt><dd className="font-display text-xl">{sh.reportedWeight != null ? kg(sh.reportedWeight) : legacy ? <Unknown /> : "—"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">مجموع التخصيص لكل توريد</dt><dd className="font-display text-xl">{total != null ? kg(total) : <Unknown />}</dd></div>
        </dl>
        {total == null && <p className="mt-2 text-xs text-muted-foreground">توزيع الوزن على التوريدات غير مسجّل في الجداول القديمة.</p>}
      </Panel>
      </div>
      <Panel title="مسار الحالة" className="mb-6">
        {legacy ? <p className="text-sm">الحالة <Unknown /> — لم تُسجّل حالة الشحنة في النظام القديم، ولا يمكن تحديثها من هنا.</p> : <>
        <ol className="flex flex-wrap items-center gap-2">
          {flow.map((st, i) => (<li key={st} className="flex items-center gap-2"><span className={i <= idx ? "" : "opacity-40"}><Status s={st} /></span>{i < 2 && <ChevronLeft className="size-4 opacity-30" />}</li>))}
        </ol>
        {next && can(s.currentUser, "shipping") && <Btn className="mt-4" disabled={pending} onClick={() => run("updateShipment", { shipmentId: sh.id, status: next })} data-testid="button-advance-shipment">{nextLabel[next]}</Btn>}</>}
        <p className="mt-3 text-xs text-muted-foreground">ملف المشتري سجل أثر داخلي للتعاونية — ليس شهادة منشأ رسمية، ولا يتضمن أي معلومات مالية.</p>
      </Panel>
      <Panel title="الأثر حتى المزارع">
        <p className="mb-2 text-xs text-muted-foreground">درجة الجودة: <span dir="ltr">{GRADE_HELPER}</span></p>
        <Table head={["التوريد", "المزارع", "القرية", "المحصول", "درجة الجودة", "تاريخ الاستلام", "الوزن"]}>
          {sh.lines.map((l, i) => { const d = s.deliveries.find((x) => x.id === l.deliveryId); const g = s.growers.find((x) => x.id === d?.growerId); return (
            <tr key={i}><td className="num px-3 py-2.5">{d ? <Link href={`/deliveries/${d.id}`} className="text-primary hover:underline">{d.number}</Link> : "—"}</td><td className="px-3">{g?.name ?? "—"}</td><td className="px-3">{g?.village ?? "—"}</td>
              <td className="px-3">{d ? known(d.crop) : "—"}</td><td className="px-3">{d ? <GradeDisplay grade={lastGrade(d)} /> : "—"}{d && isLegacy(d) && d.legacyGrade ? <span className="text-xs text-muted-foreground"> (أصلية)</span> : null}</td><td className="num px-3">{d ? known(d.date) : "—"}</td><td className="num px-3 font-medium">{l.allocationUnknown ? <Unknown /> : kg(l.weight)}</td></tr>); })}
        </Table>
      </Panel>
    </div>
  );
}

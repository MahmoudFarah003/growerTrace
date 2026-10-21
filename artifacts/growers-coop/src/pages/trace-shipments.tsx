import { useState, type FormEvent } from "react";
import { Link, useParams } from "wouter";
import { Download, Ship, ArrowRight, ChevronLeft } from "lucide-react";
import { useTrace, can, kg, dt, today, decimals, isDate, remaining, lastGrade } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, Status, inputCls } from "@/components/trace-ui";

export function Shipments() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ buyer: "", destination: "", date: today() });
  const [lines, setLines] = useState({} as Record<string, string>);
  const [err, setErr] = useState({} as Record<string, string>);
  const allowed = can(s.currentUser.role, "ship");
  const avail = s.deliveries.filter((d) => d.status === "approved" && remaining(s, d) > 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.buyer.trim()) er.buyer = "المشتري مطلوب";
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
    if (await run("createShipment", { buyer: f.buyer.trim(), destination: f.destination.trim(), date: f.date, lines: ls })) { setLines({}); setF({ buyer: "", destination: "", date: today() }); }
  }

  return (
    <div>
      <PageHead kicker="الأثر حتى المشتري" title="الشحنات" sub="تُبنى من الوزن المقبول المتبقي في التوريدات المعتمدة فقط." />
      {allowed && (
        <Panel title="شحنة جديدة" className="mb-6">
          {avail.length === 0 ? <Empty title="لا أوزان متاحة للشحن" body="تحتاج توريدات معتمدة بوزن مقبول غير مخصّص." href="/deliveries" cta="التوريدات" /> :
          <form onSubmit={submit} noValidate className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Field id="s-buyer" label="المشتري" error={err.buyer}><input id="s-buyer" className={inputCls} value={f.buyer} onChange={(e) => setF({ ...f, buyer: e.target.value })} data-testid="input-shipment-buyer" /></Field>
              <Field id="s-dest" label="الوجهة" error={err.destination}><input id="s-dest" className={inputCls} value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} data-testid="input-shipment-destination" /></Field>
              <Field id="s-date" label="التاريخ" error={err.date}><input id="s-date" type="date" className={inputCls} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-shipment-date" /></Field>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">التخصيص من التوريدات</legend>
              {err.lines && <p role="alert" className="mb-2 text-xs text-destructive">{err.lines}</p>}
              <Table head={["التوريد", "المزارع", "المحصول/الدرجة", "المتبقي", "وزن الشحنة (كغ)"]}>
                {avail.map((d) => (
                  <tr key={d.id}><td className="num px-3 py-2">{d.number}</td><td className="px-3">{s.growers.find((g) => g.id === d.growerId)?.name}</td><td className="px-3">{d.crop} · {lastGrade(d)}</td><td className="num px-3">{kg(remaining(s, d))}</td>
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
              <tr key={sh.id} data-testid={`row-shipment-${sh.id}`}><td className="num px-3 py-2.5 font-medium">{sh.number}</td><td className="px-3">{sh.buyer}</td><td className="px-3">{sh.destination}</td><td className="num px-3">{sh.date}</td>
                <td className="num px-3">{kg(sh.lines.reduce((a, l) => a + l.weight, 0))}</td><td className="px-3"><Status s={sh.status} /></td>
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
  const idx = flow.indexOf(sh.status);
  const next = flow[idx + 1];

  return (
    <div>
      <Link href="/shipments" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowRight className="size-4" />الشحنات</Link>
      <PageHead kicker={`${sh.destination} · ${sh.date}`} title={`شحنة ${sh.number} إلى ${sh.buyer}`} sub={`أنشأها ${sh.actor} في ${dt(sh.at)}`}
        action={<a href={`/api/growertrace/exports/shipment/${sh.id}`} download className="inline-flex h-10 items-center gap-2 rounded-md border border-primary/25 px-4 text-sm font-medium text-primary hover:bg-accent" data-testid="link-download-shipment"><Download className="size-4" />ملف المشتري CSV</a>} />
      <Panel title="مسار الحالة" className="mb-6">
        <ol className="flex flex-wrap items-center gap-2">
          {flow.map((st, i) => (<li key={st} className="flex items-center gap-2"><span className={i <= idx ? "" : "opacity-40"}><Status s={st} /></span>{i < 2 && <ChevronLeft className="size-4 opacity-30" />}</li>))}
        </ol>
        {next && can(s.currentUser.role, "ship") && <Btn className="mt-4" disabled={pending} onClick={() => run("updateShipment", { shipmentId: sh.id, status: next })} data-testid="button-advance-shipment">{nextLabel[next]}</Btn>}
        <p className="mt-3 text-xs text-muted-foreground">ملف المشتري سجل أثر داخلي للتعاونية — ليس شهادة منشأ رسمية، ولا يتضمن أي معلومات مالية.</p>
      </Panel>
      <Panel title="الأثر حتى المزارع">
        <Table head={["التوريد", "المزارع", "القرية", "المحصول", "الدرجة", "تاريخ الاستلام", "الوزن"]}>
          {sh.lines.map((l, i) => { const d = s.deliveries.find((x) => x.id === l.deliveryId); const g = s.growers.find((x) => x.id === d?.growerId); return (
            <tr key={i}><td className="num px-3 py-2.5">{d ? <Link href={`/deliveries/${d.id}`} className="text-primary hover:underline">{d.number}</Link> : "—"}</td><td className="px-3">{g?.name}</td><td className="px-3">{g?.village}</td>
              <td className="px-3">{d?.crop}</td><td className="px-3">{d ? lastGrade(d) : ""}</td><td className="num px-3">{d?.date}</td><td className="num px-3 font-medium">{kg(l.weight)}</td></tr>); })}
        </Table>
      </Panel>
    </div>
  );
}

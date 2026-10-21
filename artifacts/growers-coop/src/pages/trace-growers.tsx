import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Search, Plus } from "lucide-react";
import { useTrace, can, ledger, money } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

export default function Growers() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ name: "", village: "", phone: "" });
  const [err, setErr] = useState({} as Record<string, string>);
  const [q, setQ] = useState("");
  const allowed = can(s.currentUser.role, "receive");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "الاسم مطلوب";
    if (!f.village.trim()) er.village = "القرية مطلوبة";
    if (!/^[+\d][\d\s-]{5,}$/.test(f.phone.trim())) er.phone = "رقم هاتف غير صالح";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("addGrower", { name: f.name.trim(), village: f.village.trim(), phone: f.phone.trim() })) setF({ name: "", village: "", phone: "" });
  }
  const list = s.growers.filter((g) => [g.name, g.village, g.phone].join(" ").includes(q.trim()));

  return (
    <div>
      <PageHead kicker="الخطوة الأولى" title="المزارعون" sub="كل توريد يرتبط بمزارع مسجّل. لا تُحذف السجلات حفاظاً على الأثر." />
      <div className="grid gap-6 lg:grid-cols-3">
        {allowed && (
          <Panel title="مزارع جديد">
            <form onSubmit={submit} className="space-y-3" noValidate>
              <Field id="g-name" label="الاسم الكامل" error={err.name}><input id="g-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={!!err.name} data-testid="input-grower-name" /></Field>
              <Field id="g-village" label="القرية" error={err.village}><input id="g-village" className={inputCls} value={f.village} onChange={(e) => setF({ ...f, village: e.target.value })} aria-invalid={!!err.village} data-testid="input-grower-village" /></Field>
              <Field id="g-phone" label="الهاتف" error={err.phone}><input id="g-phone" dir="ltr" inputMode="tel" className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} aria-invalid={!!err.phone} data-testid="input-grower-phone" /></Field>
              <Btn type="submit" disabled={pending} className="w-full" data-testid="button-add-grower"><Plus className="size-4" />تسجيل المزارع</Btn>
            </form>
          </Panel>
        )}
        <Panel title={`السجل (${s.growers.length})`} className={allowed ? "lg:col-span-2" : "lg:col-span-3"}
          aside={<label className="relative"><span className="sr-only">بحث</span><Search className="absolute right-2.5 top-2.5 size-4 opacity-40" /><input type="search" className={inputCls + " h-9 w-48 pr-8"} placeholder="بحث بالاسم أو القرية" value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-search-growers" /></label>}>
          {s.growers.length === 0 ? <Empty title="لا مزارعين بعد" body="ابدأ بتسجيل أول مزارع، ثم استلم توريده على الميزان." /> :
            list.length === 0 ? <p className="text-sm text-muted-foreground">لا نتائج مطابقة.</p> :
            <Table head={["الاسم", "القرية", "الهاتف", "الهكتارات", "التوريدات", "الرصيد"]}>
              {list.map((g) => (
                <tr key={g.id} data-testid={`row-grower-${g.id}`}>
                  <td className="px-3 py-2.5 font-medium">{g.name}</td><td className="px-3">{g.village}</td><td className="num px-3" dir="ltr">{g.phone || "—"}</td><td className="num px-3">{g.hectares != null ? g.hectares.toLocaleString("en-US") : "—"}</td>
                  <td className="num px-3">{s.deliveries.filter((d) => d.growerId === g.id).length}</td>
                  <td className="num px-3 text-xs"><Link href={`/payments?grower=${g.id}`} className="text-primary hover:underline">{ledger(s, g.id).map((l) => money(l.balance, l.currency)).join(" · ") || "—"}</Link></td>
                </tr>))}
            </Table>}
        </Panel>
      </div>
    </div>
  );
}

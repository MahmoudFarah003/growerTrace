import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Search, Plus, Pencil, X, Lock } from "lucide-react";
import { useTrace, can, ledger, money, isLegacy, type XGrower } from "@/lib/trace";
import { Historical } from "@/components/trace-ui";
import { PageHead, Panel, Field, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

export default function Growers() {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ name: "", village: "", phone: "" });
  const [err, setErr] = useState({} as Record<string, string>);
  const [q, setQ] = useState("");
  const allowed = can(s.currentUser, "farmers.create");
  const editor = can(s.currentUser, "farmers.edit");
  const finance = can(s.currentUser, "finance");
  const [editing, setEditing] = useState(null as XGrower | null);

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
            <Table head={["الاسم", "القرية", "الهاتف", "الهكتارات", "التوريدات", ...(finance ? ["الرصيد"] : []), ...(editor ? [""] : [])]}>
              {list.map((g) => (
                <tr key={g.id} data-testid={`row-grower-${g.id}`}>
                  <td className="px-3 py-2.5 font-medium">{g.name}{isLegacy(g) && <Historical className="mr-2" />}</td><td className="px-3">{g.village}</td><td className="num px-3" dir="ltr">{g.phone || "—"}</td><td className="num px-3">{g.hectares != null ? g.hectares.toLocaleString("en-US") : "—"}</td>
                  <td className="num px-3">{s.deliveries.filter((d) => d.growerId === g.id).length}</td>
                  {finance && <td className="num px-3 text-xs"><Link href={`/payments?grower=${g.id}`} className="text-primary hover:underline">{ledger(s, g.id).map((l) => money(l.balance, l.currency)).join(" · ") || "—"}</Link></td>}
                  {editor && <td className="px-3">{isLegacy(g) ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="سجل تاريخي للقراءة فقط"><Lock className="size-3" />مقفل</span> :
                    <button onClick={() => setEditing(g)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline" data-testid={`button-edit-grower-${g.id}`}><Pencil className="size-3" />تعديل</button>}</td>}
                </tr>))}
            </Table>}
        </Panel>
      </div>
      {editing && <EditGrower key={editing.id} g={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditGrower({ g, onClose }: { g: XGrower; onClose: () => void }) {
  const { state: s, run, pending } = useTrace();
  const [f, setF] = useState({ name: g.name, village: g.village, phone: g.phone, hectares: g.hectares != null ? String(g.hectares) : "" });
  const [err, setErr] = useState({} as Record<string, string>);
  const linked = s.deliveries.filter((d) => d.growerId === g.id);
  const blocked = linked.some((d) => isLegacy(d) || d.status !== "received") || s.payments.some((p) => p.growerId === g.id);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "الاسم مطلوب";
    if (!f.village.trim()) er.village = "القرية مطلوبة";
    if (!/^[+\d][\d\s-]{5,}$/.test(f.phone.trim())) er.phone = "رقم هاتف غير صالح";
    const h = Number(f.hectares);
    if (f.hectares.trim() && !(h >= 0)) er.hectares = "رقم موجب";
    setErr(er); if (Object.keys(er).length) return;
    const payload: Record<string, unknown> = { growerId: g.id, name: f.name.trim(), village: f.village.trim(), phone: f.phone.trim() };
    if (f.hectares.trim()) payload.hectares = h;
    if (await run("editGrower", payload)) onClose();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(346_40%_10%/.45)] p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="eg-title" className="rise w-full max-w-md rounded-xl border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 id="eg-title" className="font-display text-xl">تعديل {g.name}</h2><button onClick={onClose} aria-label="إغلاق" className="rounded p-1 hover:bg-muted" data-testid="button-close-edit-grower"><X className="size-4" /></button></div>
        <div className={"mb-4 rounded-lg border p-3 text-xs leading-relaxed " + (blocked ? "border-destructive/30 bg-destructive/5" : "bg-muted/50 text-muted-foreground")}>
          {blocked ? "لهذا المزارع توريدات مُقيّمة أو معتمدة أو تاريخية، أو دفعات مسجلة. سيرفض النظام التعديل حفاظاً على سلسلة الأثر — صحّح عبر الإدارة إن لزم." : "التعديل مسموح فقط ما دامت كل توريدات المزارع مُستلمة دون تقييم، ولا دفعات مسجلة. يُحفظ الفرق في سجل التدقيق."}
        </div>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <Field id="eg-name" label="الاسم الكامل" error={err.name}><input id="eg-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-edit-grower-name" /></Field>
          <Field id="eg-village" label="القرية" error={err.village}><input id="eg-village" className={inputCls} value={f.village} onChange={(e) => setF({ ...f, village: e.target.value })} data-testid="input-edit-grower-village" /></Field>
          <Field id="eg-phone" label="الهاتف" error={err.phone}><input id="eg-phone" dir="ltr" className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="input-edit-grower-phone" /></Field>
          <Field id="eg-ha" label="الهكتارات (اختياري)" error={err.hectares}><input id="eg-ha" dir="ltr" inputMode="decimal" className={inputCls} value={f.hectares} onChange={(e) => setF({ ...f, hectares: e.target.value })} data-testid="input-edit-grower-hectares" /></Field>
          <div className="flex gap-2 pt-1"><Btn type="submit" disabled={pending} className="flex-1" data-testid="button-save-grower">حفظ</Btn><Btn type="button" variant="ghost" onClick={onClose}>إلغاء</Btn></div>
        </form>
      </div>
    </div>
  );
}

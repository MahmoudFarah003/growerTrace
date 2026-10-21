import { useState, type FormEvent } from "react";
import { Plus, Search, ShieldCheck } from "lucide-react";
import { useTrace, can, buyersOf } from "@/lib/trace";
import { PageHead, Panel, Field, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

const contractLabel: Record<string, string> = { active: "عقد ساري", pending: "قيد التفاوض", expired: "منتهٍ", none: "بلا عقد" };

export default function Buyers() {
  const { state: s, run, pending } = useTrace();
  const buyers = buyersOf(s);
  const blank = { name: "", country: "", contractStatus: "active", requiresCertification: false, contactEmail: "", notes: "" };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState({} as Record<string, string>);
  const [q, setQ] = useState("");
  const allowed = can(s.currentUser.role, "ship");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "الاسم مطلوب";
    if (!f.country.trim()) er.country = "البلد مطلوب";
    if (!f.contractStatus.trim()) er.contractStatus = "حالة العقد مطلوبة";
    if (f.contactEmail.trim() && !/^\S+@\S+\.\S+$/.test(f.contactEmail.trim())) er.contactEmail = "بريد غير صالح";
    setErr(er); if (Object.keys(er).length) return;
    if (await run("addBuyer", { name: f.name.trim(), country: f.country.trim(), contractStatus: f.contractStatus.trim(), requiresCertification: f.requiresCertification, contactEmail: f.contactEmail.trim(), notes: f.notes.trim() })) setF(blank);
  }
  const needle = q.trim();
  const list = buyers.filter((b) => [b.name, b.country, b.contactEmail, b.notes].join(" ").toLowerCase().includes(needle.toLowerCase()));

  return (
    <div>
      <PageHead kicker="الأثر حتى المشتري" title="المشترون" sub="سجل المشترين وعقودهم ومتطلبات الشهادات. تُربط الشحنات بالمشتري من هنا." />
      <div className="grid gap-6 lg:grid-cols-3">
        {allowed && (
          <Panel title="مشترٍ جديد">
            <form onSubmit={submit} className="space-y-3" noValidate>
              <Field id="b-name" label="الاسم" error={err.name}><input id="b-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-buyer-name" /></Field>
              <Field id="b-country" label="البلد" error={err.country}><input id="b-country" className={inputCls} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} data-testid="input-buyer-country" /></Field>
              <Field id="b-contract" label="حالة العقد" error={err.contractStatus}>
                <select id="b-contract" className={inputCls} value={f.contractStatus} onChange={(e) => setF({ ...f, contractStatus: e.target.value })} data-testid="select-buyer-contract">
                  {Object.entries(contractLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.requiresCertification} onChange={(e) => setF({ ...f, requiresCertification: e.target.checked })} className="size-4 accent-[hsl(var(--primary))]" data-testid="checkbox-buyer-cert" />يشترط شهادة</label>
              <Field id="b-email" label="بريد التواصل" error={err.contactEmail}><input id="b-email" dir="ltr" type="email" className={inputCls} value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} data-testid="input-buyer-email" /></Field>
              <Field id="b-notes" label="ملاحظات"><textarea id="b-notes" rows={3} className={inputCls + " h-auto py-2"} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} data-testid="input-buyer-notes" /></Field>
              <Btn type="submit" disabled={pending} className="w-full" data-testid="button-add-buyer"><Plus className="size-4" />إضافة المشتري</Btn>
            </form>
          </Panel>
        )}
        <Panel title={`السجل (${buyers.length})`} className={allowed ? "lg:col-span-2" : "lg:col-span-3"}
          aside={<label className="relative"><span className="sr-only">بحث</span><Search className="absolute right-2.5 top-2.5 size-4 opacity-40" /><input type="search" className={inputCls + " h-9 w-48 pr-8"} placeholder="بحث بالاسم أو البلد" value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-search-buyers" /></label>}>
          {buyers.length === 0 ? <Empty title="لا مشترين بعد" body="أضف مشترياً لتتمكن من ربط الشحنات به." /> :
            list.length === 0 ? <p className="text-sm text-muted-foreground">لا نتائج مطابقة.</p> :
            <Table head={["الاسم", "البلد", "العقد", "الشهادة", "التواصل", "الشحنات", "ملاحظات"]}>
              {list.map((b) => (
                <tr key={b.id} data-testid={`row-buyer-${b.id}`}>
                  <td className="px-3 py-2.5 font-medium">{b.name}</td><td className="px-3">{b.country || "—"}</td>
                  <td className="px-3"><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{contractLabel[b.contractStatus] ?? (b.contractStatus || "—")}</span></td>
                  <td className="px-3">{b.requiresCertification ? <span className="inline-flex items-center gap-1 text-xs text-primary"><ShieldCheck className="size-3.5" />مطلوبة</span> : <span className="text-xs text-muted-foreground">غير مطلوبة</span>}</td>
                  <td className="px-3 text-xs" dir="ltr">{b.contactEmail ? <a href={`mailto:${b.contactEmail}`} className="text-primary hover:underline">{b.contactEmail}</a> : "—"}</td>
                  <td className="num px-3">{s.shipments.filter((sh) => sh.buyerId === b.id).length}</td>
                  <td className="max-w-[16rem] px-3 text-xs text-muted-foreground">{b.notes || "—"}</td>
                </tr>))}
            </Table>}
        </Panel>
      </div>
    </div>
  );
}

import { useState } from "react";
import { StaffRole } from "@workspace/api-client-react";
import { useTrace, can, roleLabel, actionLabel, dt } from "@/lib/trace";
import { PageHead, Panel, Empty, Table, Btn, inputCls } from "@/components/trace-ui";

export function Staff() {
  const { state: s, run, pending } = useTrace();
  const [draft, setDraft] = useState({} as Record<string, string>);
  const admin = can(s.currentUser.role, "admin");
  const sorted = [...s.staff].sort((a, b) => (a.role === "pending" ? -1 : 0) - (b.role === "pending" ? -1 : 0));
  return (
    <div>
      <PageHead kicker="الإدارة" title="الفريق والصلاحيات" sub="يظهر هنا كل من سجّل الدخول. الحسابات الجديدة تنتظر تعيين دور قبل الوصول للسجلات." />
      <Panel>
        {s.staff.length === 0 ? <Empty title="لا أعضاء" body="سيظهر المستخدمون بعد تسجيل دخولهم." /> :
          <Table head={["الاسم", "الدور الحالي", admin ? "تعيين" : ""]}>
            {sorted.map((m) => {
              const v = draft[m.id] ?? m.role;
              return (
                <tr key={m.id} data-testid={`row-staff-${m.id}`}>
                  <td className="px-3 py-2.5 font-medium">{m.name}{m.id === s.currentUser.id && <span className="mr-2 text-xs text-muted-foreground">(أنت)</span>}</td>
                  <td className="px-3"><span className={m.role === "pending" ? "rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground" : "text-sm"}>{roleLabel[m.role]}</span></td>
                  <td className="px-3 py-1.5">{admin && (
                    <div className="flex items-center gap-2">
                      <label className="sr-only" htmlFor={"r" + m.id}>دور {m.name}</label>
                      <select id={"r" + m.id} className={inputCls + " h-9 w-40"} value={v} onChange={(e) => setDraft({ ...draft, [m.id]: e.target.value })} data-testid={`select-role-${m.id}`}>
                        {Object.values(StaffRole).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                      </select>
                      <Btn className="h-9" disabled={pending || v === m.role} onClick={async () => { if (await run("setStaff", { userId: m.id, role: v })) setDraft({ ...draft, [m.id]: undefined as unknown as string }); }} data-testid={`button-save-role-${m.id}`}>حفظ</Btn>
                    </div>)}</td>
                </tr>);
            })}
          </Table>}
      </Panel>
    </div>
  );
}

export function Audit() {
  const { state: s } = useTrace();
  const [q, setQ] = useState("");
  const list = [...s.audit].reverse().filter((a) => !q || [a.action, actionLabel[a.action], a.actor, a.details, a.entityId].join(" ").includes(q));
  return (
    <div>
      <PageHead kicker="لا شيء يُمحى" title="سجل التدقيق" sub="كل عملية مسجّلة باسم منفذها ووقتها، من الأحدث إلى الأقدم." />
      <Panel aside={<span />} title={`${s.audit.length} عملية`}>
        <input type="search" aria-label="بحث في السجل" placeholder="بحث بالمنفذ أو العملية" className={inputCls + " mb-4 md:max-w-sm"} value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-search-audit" />
        {s.audit.length === 0 ? <Empty title="السجل فارغ" body="ستظهر العمليات هنا فور تنفيذها." /> :
          <ol className="relative space-y-3 border-r-2 border-primary/15 pr-5">
            {list.map((a) => (
              <li key={a.id} className="relative" data-testid={`audit-${a.id}`}>
                <span className="absolute -right-[27px] top-1.5 size-3 rounded-full border-2 border-card bg-primary/70" />
                <div className="flex flex-wrap items-baseline gap-x-3 text-sm"><b>{actionLabel[a.action] ?? a.action}</b><span className="text-muted-foreground">{a.actor}</span><span className="num text-xs text-muted-foreground">{dt(a.at)}</span></div>
                <div className="text-sm text-foreground/80">{a.details}</div>
              </li>))}
          </ol>}
      </Panel>
    </div>
  );
}

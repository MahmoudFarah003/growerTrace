import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Check, KeyRound, UserPlus, Power, Save, X, Link2, Building, Users2 } from "lucide-react";
import {
  AccountRole, useGetCooperativeProfile, useUpdateCooperativeProfile, getGetCooperativeProfileQueryKey,
  useListEmployees, useCreateEmployee, useUpdateEmployee, useResetEmployeePassword, getListEmployeesQueryKey,
  useGetAccountAudit, getGetAccountAuditQueryKey, getGetCurrentAuthUserQueryKey,
} from "@workspace/api-client-react";
import type { Employee, AccountAuditEvent } from "@workspace/api-client-react";
import { useTrace, roleLabel, actionLabel, dt, PERMISSIONS, permLabel, rolePreset, type Perm } from "@/lib/trace";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { PageHead, Panel, Empty, Table, Btn, Field, inputCls } from "@/components/trace-ui";
import { cn } from "@/lib/utils";
import { GradeDisplay, GradeHelper } from "@/components/trace-ui";
import { employeePermissionInput } from "@/lib/account-permissions";

const errMsg = (e: unknown) => { const x = e as { data?: { error?: string }; message?: string }; return x.data?.error || x.message || "تعذر تنفيذ العملية"; };
const roles = Object.values(AccountRole);

function Bar({ rows }: { rows: number }) {
  return <div className="space-y-2">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-9 animate-pulse rounded-md bg-muted" />)}</div>;
}
function Failed({ onRetry }: { onRetry: () => void }) {
  return <div className="rounded-lg border border-destructive/30 p-4 text-sm" role="alert">تعذر التحميل. <button className="text-primary hover:underline" onClick={onRetry}>إعادة المحاولة</button></div>;
}

/* ---------- private link reveal ---------- */
function LinkReveal({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const full = url.startsWith("http") ? url : window.location.origin + url;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(150_20%_10%/.5)] p-4">
      <div role="dialog" aria-modal="true" className="rise w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl" data-testid="dialog-activation-link">
        <div className="flex items-center gap-2"><Link2 className="size-5 text-primary" /><h2 className="font-display text-xl">{title}</h2></div>
        <p className="mt-2 text-sm text-muted-foreground">هذا الرابط يظهر مرة واحدة فقط. انسخه وأرسله للموظف عبر قناة خاصة (رسالة مباشرة، لا مجموعة). يصلح لاستخدام واحد.</p>
        <div className="mt-4 break-all rounded-lg border border-dashed border-primary/30 bg-accent/40 p-3 font-mono text-xs" dir="ltr" data-testid="text-activation-url">{full}</div>
        <div className="mt-4 flex gap-2">
          <Btn onClick={async () => { await navigator.clipboard.writeText(full); setCopied(true); }} data-testid="button-copy-link">{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "تم النسخ" : "نسخ الرابط"}</Btn>
          <Btn variant="ghost" onClick={onClose} data-testid="button-close-link">أغلقت، لن يظهر مجدداً</Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------- permissions picker ---------- */
function PermPicker({ role, value, onChange }: { role: string; value: string[]; onChange: (v: string[]) => void }) {
  const isAdmin = role === "admin";
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{isAdmin ? "المدير يملك كل الصلاحيات دائماً." : "ابدأ من قالب الدور ثم أضف أو انزع صلاحيات فردية."}</span>
        {!isAdmin && <button type="button" className="text-primary hover:underline" onClick={() => onChange(rolePreset[role as keyof typeof rolePreset] ?? [])} data-testid="button-apply-preset">قالب الدور</button>}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {PERMISSIONS.map((p) => {
          const on = isAdmin || value.includes(p);
          const locked = isAdmin || p === "admin";
          return (
            <label key={p} className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition", on ? "border-primary/40 bg-accent/60 text-accent-foreground" : "bg-card", locked && "cursor-not-allowed opacity-70")}>
              <input type="checkbox" className="accent-[hsl(var(--primary))]" checked={on} disabled={locked} onChange={(e) => onChange(e.target.checked ? [...value, p] : value.filter((x) => x !== p))} data-testid={`checkbox-perm-${p}`} />
              {permLabel[p]}
            </label>);
        })}
      </div>
    </div>
  );
}

/* ---------- cooperative profile ---------- */
const profileFields = [["address", "العنوان"], ["phone", "هاتف التعاونية"], ["registration", "رقم التسجيل"], ["manager", "اسم المسؤول"]] as const;

function CoopProfile() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetCooperativeProfile();
  const upd = useUpdateCooperativeProfile();
  const [f, setF] = useState(null as null | Record<string, string>);
  useEffect(() => {
    if (q.data && f === null) {
      const p = q.data.cooperative.profile;
      setF({ name: q.data.cooperative.name, ...Object.fromEntries(profileFields.map(([k]) => [k, typeof p[k] === "string" ? (p[k] as string) : ""])) });
    }
  }, [q.data, f]);
  if (q.isLoading || (q.data && !f)) return <Panel title="ملف التعاونية"><Bar rows={3} /></Panel>;
  if (q.error || !f) return <Panel title="ملف التعاونية"><Failed onRetry={() => void q.refetch()} /></Panel>;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f!.name.trim()) { toast({ variant: "destructive", title: "اسم التعاونية مطلوب" }); return; }
    const { name, ...rest } = f!;
    try {
      const r = await upd.mutateAsync({ data: { name: name.trim(), profile: { ...q.data!.cooperative.profile, ...rest } } });
      qc.setQueryData(getGetCooperativeProfileQueryKey(), r);
      void qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetCurrentAuthUserQueryKey() });
      toast({ title: "تم حفظ ملف التعاونية" });
    } catch (x) { toast({ variant: "destructive", title: "لم يُحفظ", description: errMsg(x) }); }
  }
  return (
    <Panel title="ملف التعاونية" aside={<Building className="size-4 text-muted-foreground" />}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field id="c-name" label="اسم التعاونية"><input id="c-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-coop-name" /></Field>
        {profileFields.map(([k, l]) => (
          <Field key={k} id={"c-" + k} label={l}><input id={"c-" + k} className={inputCls} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`input-coop-${k}`} /></Field>
        ))}
        <Btn type="submit" disabled={upd.isPending} className="w-full" data-testid="button-save-coop"><Save className="size-4" />{upd.isPending ? "جارٍ الحفظ..." : "حفظ الملف"}</Btn>
      </form>
    </Panel>
  );
}

/* ---------- create employee ---------- */
function CreateEmployee({ onLink }: { onLink: (url: string) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateEmployee();
  const [f, setF] = useState({ email: "", name: "", role: "receiver" as AccountRole, permissions: rolePreset.receiver as string[] });
  const [err, setErr] = useState({} as Record<string, string>);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "الاسم مطلوب";
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) er.email = "بريد إلكتروني غير صالح";
    setErr(er); if (Object.keys(er).length) return;
    try {
      const r = await create.mutateAsync({ data: { email: f.email.trim(), name: f.name.trim(), ...employeePermissionInput(f.role, f.permissions) } });
      void qc.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() });
      setF({ email: "", name: "", role: "receiver", permissions: rolePreset.receiver });
      onLink(r.activationUrl);
    } catch (x) { toast({ variant: "destructive", title: "لم يُنشأ الحساب", description: errMsg(x) }); }
  }
  return (
    <Panel title="موظف جديد" aside={<UserPlus className="size-4 text-muted-foreground" />}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field id="n-name" label="الاسم" error={err.name}><input id="n-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-employee-name" /></Field>
        <Field id="n-email" label="البريد الإلكتروني" error={err.email}><input id="n-email" type="email" dir="ltr" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="input-employee-email" /></Field>
        <Field id="n-role" label="الدور">
          <select id="n-role" className={inputCls} value={f.role} onChange={(e) => { const r = e.target.value as AccountRole; setF({ ...f, role: r, permissions: rolePreset[r] }); }} data-testid="select-employee-role">
            {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
          </select></Field>
        <PermPicker role={f.role} value={f.permissions} onChange={(p) => setF({ ...f, permissions: p })} />
        <Btn type="submit" disabled={create.isPending} className="w-full" data-testid="button-create-employee"><UserPlus className="size-4" />{create.isPending ? "جارٍ الإنشاء..." : "إنشاء وإصدار رابط التفعيل"}</Btn>
        <p className="text-xs text-muted-foreground">يمكن للموظف أيضاً طلب حساب بنفسه؛ يظهر في القائمة بانتظار التحقق والصلاحيات.</p>
      </form>
    </Panel>
  );
}

/* ---------- edit employee ---------- */
function EditEmployee({ emp, onClose, onLink }: { emp: Employee; onClose: () => void; onLink: (url: string) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const upd = useUpdateEmployee();
  const reset = useResetEmployeePassword();
  const [f, setF] = useState({ name: emp.name, role: emp.role, permissions: emp.permissions });
  const [confirmReset, setConfirmReset] = useState(false);
  const self = user?.id === emp.userId;
  const after = () => {
    void qc.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() });
    if (self) void qc.invalidateQueries({ queryKey: getGetCurrentAuthUserQueryKey() });
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await upd.mutateAsync({ userId: emp.userId, data: { name: f.name.trim(), ...employeePermissionInput(f.role, f.permissions) } });
      after(); toast({ title: "تم حفظ الموظف" }); onClose();
    } catch (x) { toast({ variant: "destructive", title: "لم يُحفظ", description: errMsg(x) }); }
  }
  async function doReset() {
    try { const r = await reset.mutateAsync({ userId: emp.userId }); after(); onClose(); onLink(r.activationUrl); }
    catch (x) { toast({ variant: "destructive", title: "تعذر إصدار الرابط", description: errMsg(x) }); }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(150_20%_10%/.45)] p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="rise max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-xl border bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()} data-testid="dialog-edit-employee">
        <div className="mb-1 flex items-center justify-between"><h2 className="font-display text-xl">{emp.name}</h2><button onClick={onClose} aria-label="إغلاق" className="rounded p-1 hover:bg-muted"><X className="size-4" /></button></div>
        <div className="mb-4 text-xs text-muted-foreground" dir="ltr">{emp.email}</div>
        {emp.role === "pending" && <div className="mb-4 rounded-lg border border-[hsl(38_70%_70%)] bg-[hsl(38_90%_95%)] p-3 text-xs leading-relaxed text-[hsl(30_70%_25%)]" data-testid="notice-pending-account">طلب حساب ذاتي. تحقق من هوية صاحبه خارج النظام قبل الاعتماد، ثم اختر دوراً وصلاحيات واحفظ. حتى ذلك لا يرى أي بيانات.</div>}
        <form onSubmit={save} className="space-y-3">
          <Field id="e-name" label="الاسم"><input id="e-name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="input-edit-employee-name" /></Field>
          <Field id="e-role" label="الدور" hint={self ? "تغيير دورك قد يُفقدك صلاحية الإدارة." : undefined}>
            <select id="e-role" className={inputCls} value={f.role} onChange={(e) => { const r = e.target.value as AccountRole; setF({ ...f, role: r, permissions: rolePreset[r] }); }} data-testid="select-edit-employee-role">
              {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
            </select></Field>
          <PermPicker role={f.role} value={f.permissions} onChange={(p) => setF({ ...f, permissions: p })} />
          <Btn type="submit" disabled={upd.isPending} className="w-full" data-testid="button-save-employee"><Save className="size-4" />حفظ الدور والصلاحيات</Btn>
        </form>
        <div className="mt-5 rounded-lg border border-dashed p-4">
          <div className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4 text-primary" />رابط إعادة تعيين كلمة المرور</div>
          <p className="mt-1 text-xs text-muted-foreground">يُبطل كلمة المرور الحالية ويُخرج الموظف من كل جلساته فوراً.</p>
          {confirmReset ? (
            <div className="mt-3 flex gap-2"><Btn onClick={doReset} disabled={reset.isPending} data-testid="button-confirm-reset">تأكيد الإبطال وإصدار الرابط</Btn><Btn variant="ghost" onClick={() => setConfirmReset(false)}>إلغاء</Btn></div>
          ) : <Btn variant="ghost" className="mt-3" onClick={() => setConfirmReset(true)} data-testid="button-reset-password">{emp.hasPassword ? "إصدار رابط إعادة تعيين" : "إصدار رابط تفعيل جديد"}</Btn>}
        </div>
      </div>
    </div>
  );
}

/* ---------- employees list ---------- */
function Employees({ onLink }: { onLink: (url: string) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const q = useListEmployees();
  const upd = useUpdateEmployee();
  const [editing, setEditing] = useState(null as Employee | null);
  async function toggle(emp: Employee) {
    try {
      await upd.mutateAsync({ userId: emp.userId, data: { active: !emp.active } });
      void qc.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetAccountAuditQueryKey() });
      toast({ title: emp.active ? "تم تعطيل الحساب وإنهاء جلساته" : "تم تفعيل الحساب" });
    } catch (x) { toast({ variant: "destructive", title: "تعذر التغيير", description: errMsg(x) }); }
  }
  const list = q.data?.employees ?? [];
  return (
    <Panel title={`الموظفون (${list.length})`} className="lg:col-span-2" aside={<Users2 className="size-4 text-muted-foreground" />}>
      {q.isLoading ? <Bar rows={4} /> : q.error ? <Failed onRetry={() => void q.refetch()} /> : list.length === 0 ? <Empty title="لا موظفين" body="أنشئ أول حساب من النموذج." /> :
        <Table head={["الموظف", "الدور", "الصلاحيات", "الحالة", ""]}>
          {list.map((m) => (
            <tr key={m.userId} className={cn(!m.active && "opacity-55")} data-testid={`row-employee-${m.userId}`}>
              <td className="px-3 py-2.5"><div className="font-medium">{m.name}{m.userId === user?.id && <span className="mr-2 text-xs text-muted-foreground">(أنت)</span>}</div><div className="text-xs text-muted-foreground" dir="ltr">{m.email}</div></td>
              <td className="px-3 text-sm">{roleLabel[m.role]}</td>
              <td className="max-w-[16rem] px-3 py-2"><div className="flex flex-wrap gap-1">{(m.role === "admin" ? ["admin"] : m.permissions).map((p) => <span key={p} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{m.role === "admin" ? "كل الصلاحيات" : permLabel[p as Perm] ?? p}</span>)}{m.role !== "admin" && m.permissions.length === 0 && <span className="text-xs text-muted-foreground">لا شيء</span>}</div></td>
              <td className="px-3 text-xs">{m.active && m.role === "pending" ? <span className="rounded-full bg-[hsl(38_90%_88%)] px-2 py-0.5 text-[hsl(30_70%_28%)]" data-testid={`status-pending-${m.userId}`} title="تحقق من هوية صاحب الطلب ثم عيّن دوراً وصلاحيات من زر تعديل">بانتظار التحقق والصلاحيات</span> : !m.active ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">معطّل</span> : !m.hasPassword ? <span className="rounded-full bg-accent px-2 py-0.5 text-accent-foreground">بانتظار التفعيل</span> : <span className="rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">فعّال</span>}</td>
              <td className="whitespace-nowrap px-3">
                <button onClick={() => setEditing(m)} className="text-xs text-primary hover:underline" data-testid={`button-edit-employee-${m.userId}`}>{m.role === "pending" ? "مراجعة واعتماد" : "تعديل"}</button>
                {m.userId !== user?.id && <button onClick={() => void toggle(m)} disabled={upd.isPending} className="mr-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive" data-testid={`button-toggle-employee-${m.userId}`}><Power className="size-3" />{m.active ? "تعطيل" : "تفعيل"}</button>}
              </td>
            </tr>))}
        </Table>}
      {editing && <EditEmployee key={editing.userId} emp={editing} onClose={() => setEditing(null)} onLink={onLink} />}
    </Panel>
  );
}

export function Staff() {
  const [link, setLink] = useState(null as string | null);
  return (
    <div>
      <PageHead kicker="الإدارة" title="الحساب والموظفون" sub="ملف التعاونية، حسابات الفريق، والأدوار مع الصلاحيات الفردية. كل تغيير يُسجّل بقيمته السابقة واللاحقة." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6"><CreateEmployee onLink={setLink} /><CoopProfile /></div>
        <Employees onLink={setLink} />
      </div>
      {link && <LinkReveal title="رابط خاص للموظف" url={link} onClose={() => setLink(null)} />}
    </div>
  );
}

/* ---------- audit ---------- */
const accountAction: Record<string, string> = {
  "shipment.sale.create": "إدخال بيع شحنة", "shipment.sale.update": "تعديل بيع شحنة",
  "coop.cost.create": "إدخال تكلفة", "coop.cost.update": "تعديل تكلفة",
  "payment.dispute.open": "تسجيل اعتراض على دفعة", "payment.dispute.close": "إغلاق اعتراض على دفعة",
  setDeliveryValue: "تسجيل أو تعديل قيمة التسليم",
  completeDeliveryGrade: "استكمال درجة الجودة",
  "employee.create": "إنشاء موظف", "employee.update": "تعديل موظف", "employee.reset": "إعادة تعيين كلمة المرور", "employee.disable": "تعطيل حساب", "employee.enable": "تفعيل حساب",
  "cooperative.update": "تعديل ملف التعاونية", "auth.login": "تسجيل دخول", "auth.logout": "تسجيل خروج", "auth.password": "تعيين كلمة مرور", "account.request": "طلب إنشاء حساب",
};
const show = (v: unknown) => v == null ? "—" : Array.isArray(v) ? v.join("، ") || "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

function AuditSaleConversion({ value, label }: { value: Record<string, unknown> | null; label: string }) {
  if (!value || typeof value.saleAmount !== "string" || typeof value.currency !== "string" ||
      typeof value.exchangeRateToIls !== "string" || typeof value.saleValueIls !== "string") return null;
  return <p className="px-2 py-2 text-sm">{label}: <span className="num" dir="ltr">
    {value.saleAmount} {value.currency} × {value.exchangeRateToIls} = {value.saleValueIls} ILS
  </span></p>;
}

function Diff({ e }: { e: AccountAuditEvent }) {
  const keys = Array.from(new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})]));
  const gradeKeys = new Set(["grade","recordedGrade","legacyGrade"]);
  const fieldLabels: Record<string, string> = {
    deliveryValueIls: "قيمة التسليم (شيكل)", reason: "السبب", disputeFlag: "اعتراض مفتوح", disputeNotes: "سبب الاعتراض",
    saleAmount: "مبلغ البيع الأصلي", currency: "العملة", exchangeRateToIls: "سعر الصرف إلى الشيكل",
    saleValueIls: "قيمة البيع بالشيكل", shipmentId: "رقم الشحنة", amountIls: "التكلفة بالشيكل",
    costDate: "تاريخ التكلفة", description: "الوصف", notes: "ملاحظات",
  };
  if (!keys.length) return null;
  return (
    <div className="mt-2 overflow-x-auto rounded-md border text-xs">
      <AuditSaleConversion value={e.before} label="البيع قبل التعديل" />
      <AuditSaleConversion value={e.after} label="البيع بعد الحفظ" />
      {keys.some(k => gradeKeys.has(k)) && <GradeHelper />}
      <table className="w-full"><thead className="bg-muted/60 text-muted-foreground"><tr><th className="px-2 py-1 text-right font-normal">الحقل</th><th className="px-2 py-1 text-right font-normal">قبل</th><th className="px-2 py-1 text-right font-normal">بعد</th></tr></thead>
        <tbody>{keys.map((k) => {
          const b = show(e.before?.[k]), a = show(e.after?.[k]);
          const isGrade = gradeKeys.has(k);
          return <tr key={k} className="border-t"><td className="px-2 py-1" dir={isGrade || fieldLabels[k] ? "rtl" : "ltr"}>{isGrade ? "درجة الجودة" : fieldLabels[k] ?? k}</td><td className={cn("px-2 py-1", b !== a && "text-destructive line-through decoration-destructive/40")}>{isGrade ? <GradeDisplay grade={typeof e.before?.[k] === "string" ? String(e.before[k]) : null} /> : b}</td><td className={cn("px-2 py-1", b !== a && "font-medium text-[hsl(78_35%_30%)]")}>{isGrade ? <GradeDisplay grade={typeof e.after?.[k] === "string" ? String(e.after[k]) : null} /> : a}</td></tr>;
        })}</tbody></table>
    </div>
  );
}

export function Audit() {
  const { state: s } = useTrace();
  const q = useGetAccountAudit({ query: { queryKey: getGetAccountAuditQueryKey(), refetchInterval: 60000 } });
  const [tab, setTab] = useState("account" as "account" | "trace");
  const [term, setTerm] = useState("");
  const events = (q.data?.events ?? []).filter((e) => !term || [e.action, accountAction[e.action], e.actorName, e.entityType, e.entityId, JSON.stringify(e.before), JSON.stringify(e.after)].join(" ").includes(term));
  const list = [...s.audit].reverse().filter((a) => !term || [a.action, actionLabel[a.action], a.actor, a.details, a.entityId].join(" ").includes(term));
  return (
    <div>
      <PageHead kicker="لا شيء يُمحى" title="سجل التدقيق" sub="أحداث الحسابات بقيمها قبل وبعد، وسجل العمليات التشغيلية كاملاً من الأحدث إلى الأقدم." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {([["account", "الحسابات والصلاحيات"], ["trace", "العمليات التشغيلية"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("rounded-full border px-4 py-1.5 text-sm transition", tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")} data-testid={`tab-audit-${k}`}>{l}</button>))}
        <input type="search" aria-label="بحث في السجل" placeholder="بحث بالمنفذ أو العملية" className={inputCls + " h-9 md:mr-auto md:max-w-xs"} value={term} onChange={(e) => setTerm(e.target.value)} data-testid="input-search-audit" />
      </div>
      {tab === "account" ? (
        <Panel title={`${q.data?.events.length ?? 0} حدثاً (آخر ٢٠٠)`}>
          {q.isLoading ? <Bar rows={5} /> : q.error ? <Failed onRetry={() => void q.refetch()} /> : events.length === 0 ? <Empty title="لا أحداث" body="ستظهر تغييرات الحسابات والملف هنا." /> :
            <ol className="relative space-y-4 border-r-2 border-primary/15 pr-5">
              {events.map((e) => (
                <li key={e.id} className="relative" data-testid={`account-audit-${e.id}`}>
                  <span className="absolute -right-[27px] top-1.5 size-3 rounded-full border-2 border-card bg-primary/70" />
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm"><b>{accountAction[e.action] ?? e.action}</b><span className="text-muted-foreground">{e.actorName ?? "النظام"}</span><span className="num text-xs text-muted-foreground">{dt(e.createdAt)}</span><span className="text-xs text-muted-foreground" dir="ltr">{e.entityType}{e.entityId ? `#${e.entityId}` : ""}</span></div>
                  <Diff e={e} />
                </li>))}
            </ol>}
        </Panel>
      ) : (
        <Panel title={`${s.audit.length} عملية`}>
          {s.audit.length === 0 ? <Empty title="السجل فارغ" body="ستظهر العمليات هنا فور تنفيذها." /> :
            <ol className="relative space-y-3 border-r-2 border-primary/15 pr-5">
              {list.map((a) => (
                <li key={a.id} className="relative" data-testid={`audit-${a.id}`}>
                  <span className="absolute -right-[27px] top-1.5 size-3 rounded-full border-2 border-card bg-primary/70" />
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm"><b>{actionLabel[a.action] ?? a.action}</b><span className="text-muted-foreground">{a.actor}</span><span className="num text-xs text-muted-foreground">{dt(a.at)}</span></div>
                  <div className="text-sm text-foreground/80">{a.details}</div>
                  {(a.before || a.after) && <Diff e={{ before: a.before ?? null, after: a.after ?? null } as AccountAuditEvent} />}
                </li>))}
            </ol>}
        </Panel>
      )}
    </div>
  );
}

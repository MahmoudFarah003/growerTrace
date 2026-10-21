import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { UserPlus, MailCheck, ShieldAlert, KeyRound } from "lucide-react";
import { useRegisterAccount, useGetManagerSetupStatus, getGetManagerSetupStatusQueryKey } from "@workspace/api-client-react";
import { Splash, Mark, darkInput } from "@/components/auth-visuals";

const bytes = (s: string) => new TextEncoder().encode(s).length;
type Errs = Partial<Record<"name" | "email" | "password" | "confirm" | "form", string>>;

export default function Register() {
  const reg = useRegisterAccount({});
  const st = useGetManagerSetupStatus({ query: { queryKey: getGetManagerSetupStatusQueryKey(), retry: 1 } });
  const managerFirst = !!st.data?.setupRequired;
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "" });
  const [err, setErr] = useState<Errs>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Errs = {};
    if (!f.name.trim()) er.name = "الاسم مطلوب.";
    else if (f.name.trim().length > 200) er.name = "الاسم طويل جداً.";
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim()) || f.email.trim().length > 254) er.email = "أدخل بريداً إلكترونياً صالحاً.";
    if ([...f.password].length < 12) er.password = "كلمة المرور ١٢ حرفاً على الأقل.";
    else if (bytes(f.password) > 72) er.password = "كلمة المرور طويلة جداً (الحد ٧٢ بايت).";
    if (!er.password && f.password !== f.confirm) er.confirm = "كلمتا المرور غير متطابقتين.";
    setErr(er);
    if (Object.keys(er).length) return;
    try {
      await reg.mutateAsync({ data: { name: f.name.trim(), email: f.email.trim(), password: f.password } });
      setF({ name: "", email: "", password: "", confirm: "" });
    } catch (x) {
      const st = (x as { status?: number }).status;
      setErr({ form: st === 429 ? "طلبات كثيرة. انتظر قليلاً ثم أعد المحاولة." : st === 409 ? "التسجيل غير متاح قبل تفعيل مدير التعاونية." : st === 400 || st === 422 ? "تحقق من البيانات المدخلة ثم أعد المحاولة." : "تعذر إرسال الطلب. تحقق من الاتصال وأعد المحاولة." });
      setF((v) => ({ ...v, password: "", confirm: "" }));
    }
  }

  const field = (k: "name" | "email" | "password" | "confirm", label: string, props: Record<string, string>) => (
    <div>
      <label className="block text-xs opacity-80" htmlFor={`r-${k}`}>{label}</label>
      <input id={`r-${k}`} className={darkInput + " mt-1"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
        aria-invalid={!!err[k]} aria-describedby={err[k] ? `r-${k}-err` : undefined} data-testid={`input-register-${k}`} {...props} />
      {err[k] && <p id={`r-${k}-err`} className="mt-1 text-xs text-[hsl(352_90%_85%)]" data-testid={`error-register-${k}`}>{err[k]}</p>}
    </div>
  );

  return (
    <Splash>
      <Mark className="size-12" />
      <h1 className="mt-4 text-2xl font-bold text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></h1>
      <div className="font-display mt-1 text-sm text-sidebar-primary">تعاونية تل الرمانة</div>
      {managerFirst ? (
        <div className="mt-6" data-testid="notice-register-manager-first">
          <KeyRound className="size-7 text-sidebar-primary" />
          <div className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">المدير أولاً</div>
          <p className="mt-2 text-sm leading-relaxed opacity-75">طلبات حسابات الموظفين تُفتح بعد تفعيل مدير التعاونية، لأنه هو من يراجعها ويمنح الصلاحيات. إن كنت المدير فافتح رابط الإعداد الخاص الذي وصلك من مشغّل المشروع.</p>
          <Link href="/setup" className="mt-5 flex h-11 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground" data-testid="link-register-to-setup">فتح حساب التعاونية</Link>
          <Link href="/login" className="mt-3 block text-center text-xs text-sidebar-primary hover:underline" data-testid="link-register-login">تسجيل الدخول</Link>
        </div>
      ) : reg.isSuccess ? (
        <div className="mt-6" role="status" data-testid="status-register-done">
          <MailCheck className="size-7 text-[hsl(78_40%_60%)]" />
          <div className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">تمت معالجة طلبك</div>
          <ul className="mt-3 list-disc space-y-2 pr-5 text-sm leading-relaxed opacity-80">
            <li>إن كان البريد جديداً على النظام فادخل به وبكلمة المرور التي اخترتها.</li>
            <li>إن كان البريد مسجلاً من قبل فلم يتغير شيء: ادخل بكلمة مرورك السابقة، أو اطلب من مدير التعاونية رابط إعادة تعيين.</li>
            <li>لن ترى أي بيانات تشغيلية حتى يتحقق المدير من هويتك ويمنحك دوراً وصلاحيات.</li>
            <li>لا يُرسل النظام أي بريد آلي؛ تواصل مع المدير مباشرة لإبلاغه.</li>
          </ul>
          <Link href="/login" className="mt-5 flex h-11 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground" data-testid="link-register-to-login">إلى تسجيل الدخول</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-3" noValidate>
          <div className="font-display text-lg text-[hsl(36_40%_96%)]">إنشاء حساب</div>
          <p className="flex gap-2 rounded-md border border-sidebar-border px-3 py-2 text-xs leading-relaxed opacity-75">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-sidebar-primary" />
            الحساب الجديد بلا أي صلاحية. بعد الإنشاء يراجع مدير التعاونية هويتك ويحدد دورك قبل أن ترى أي سجل.
          </p>
          {field("name", "الاسم الكامل", { autoComplete: "name" })}
          {field("email", "البريد الإلكتروني", { type: "email", dir: "ltr", autoComplete: "email" })}
          {field("password", "كلمة المرور (١٢ حرفاً على الأقل)", { type: "password", dir: "ltr", autoComplete: "new-password" })}
          {field("confirm", "تأكيد كلمة المرور", { type: "password", dir: "ltr", autoComplete: "new-password" })}
          {err.form && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]" data-testid="text-register-error">{err.form}</p>}
          <button type="submit" disabled={reg.isPending} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground transition hover:brightness-110 disabled:opacity-60" data-testid="button-register"><UserPlus className="size-4" />{reg.isPending ? "جارٍ الإرسال..." : "إنشاء الحساب"}</button>
          <p className="text-center text-xs opacity-70">لديك حساب؟ <Link href="/login" className="text-sidebar-primary hover:underline" data-testid="link-back-login">تسجيل الدخول</Link></p>
        </form>
      )}
    </Splash>
  );
}

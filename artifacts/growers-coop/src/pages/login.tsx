import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { LogIn, KeyRound, UserPlus } from "lucide-react";
import { useLoginWithPassword, getGetCurrentAuthUserQueryKey, useGetManagerSetupStatus, getGetManagerSetupStatusQueryKey } from "@workspace/api-client-react";
import { useAuth, clearBusinessCache } from "@/lib/auth";
import { Splash, Mark, darkInput, CoopBadge } from "@/components/auth-visuals";

export function LoginPanel({ setupRequired, cooperativeName }: { setupRequired: boolean; cooperativeName?: string }) {
  const qc = useQueryClient();
  const login = useLoginWithPassword();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (!f.email.trim() || !f.password) { setErr("أدخل البريد الإلكتروني وكلمة المرور."); return; }
    try {
      const r = await login.mutateAsync({ data: { email: f.email.trim(), password: f.password } });
      clearBusinessCache(qc);
      qc.setQueryData(getGetCurrentAuthUserQueryKey(), { user: r.user });
    } catch (x) {
      const st = (x as { status?: number }).status;
      setErr(st === 401 ? "البريد الإلكتروني أو كلمة المرور غير صحيحة، أو الحساب غير مفعّل." : st === 429 ? "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة." : "تعذر الاتصال. أعد المحاولة.");
      setF((v) => ({ ...v, password: "" }));
    }
  }
  return (
    <Splash>
      <Mark className="size-14" />
      <h1 className="mt-5 text-3xl font-bold tracking-tight text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></h1>
      <CoopBadge name={cooperativeName} />
      {setupRequired && (
        <div className="mt-5 rounded-xl border border-sidebar-primary/40 bg-sidebar-primary/10 p-4" data-testid="notice-setup-required">
          <div className="text-sm font-medium text-[hsl(36_40%_96%)]">حساب مدير التعاونية لم يُفعَّل بعد</div>
          <p className="mt-1 text-xs leading-relaxed opacity-75">الخطوة الأولى هي تفعيل المدير الحالي برابط الإعداد الخاص من مشغّل المشروع. السجلات الحالية محفوظة كما هي.</p>
          <Link href="/setup" className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground transition hover:brightness-110" data-testid="link-open-coop-account"><KeyRound className="size-4" />فتح حساب التعاونية</Link>
        </div>
      )}
      {!setupRequired && <p className="mt-3 text-sm leading-relaxed opacity-75">سجل تشغيلي واحد للفريق: من ميزان الاستلام إلى التقييم والسعر المعتمد ثم المستحقات والشحن — كل خطوة باسم من قام بها.</p>}
      <form onSubmit={submit} className="mt-6 space-y-3" noValidate>
        {setupRequired && <div className="text-xs opacity-60">موظف لديه حساب مفعّل؟ ادخل هنا.</div>}
        <label className="block text-xs opacity-80" htmlFor="l-email">البريد الإلكتروني</label>
        <input id="l-email" type="email" dir="ltr" autoComplete="username" className={darkInput} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="input-login-email" />
        <label className="block text-xs opacity-80" htmlFor="l-pass">كلمة المرور</label>
        <input id="l-pass" type="password" dir="ltr" autoComplete="current-password" className={darkInput} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="input-login-password" />
        {err && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]" data-testid="text-login-error">{err}</p>}
        <button type="submit" disabled={login.isPending} data-testid="button-login" className={setupRequired
          ? "flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-sidebar-border font-medium text-[hsl(36_40%_96%)] transition hover:border-sidebar-primary disabled:opacity-60"
          : "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary font-medium text-sidebar-primary-foreground transition hover:brightness-110 disabled:opacity-60"}><LogIn className="size-4" />{login.isPending ? "جارٍ الدخول..." : "تسجيل الدخول"}</button>
      </form>
      {!setupRequired && <>
        <Link href="/register" className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-sidebar-border text-sm font-medium text-[hsl(36_40%_96%)] transition hover:border-sidebar-primary" data-testid="link-register"><UserPlus className="size-4" />طلب حساب موظف</Link>
        <p className="mt-4 text-xs leading-relaxed opacity-50">الحساب الجديد يبقى بلا صلاحيات حتى يوافق عليه مدير التعاونية. إن نسيت كلمة المرور اطلب منه رابط إعادة تعيين خاصاً.</p>
      </>}
    </Splash>
  );
}

/** /login: always reachable for already-provisioned staff, never redirected to setup */
export default function LoginPage() {
  const auth = useAuth();
  const [, nav] = useLocation();
  const anon = !auth.loading && !auth.user;
  const st = useGetManagerSetupStatus({ query: { queryKey: getGetManagerSetupStatusQueryKey(), enabled: anon, retry: 1, staleTime: 15000 } });
  useEffect(() => { if (auth.user) nav("/"); }, [auth.user, nav]);
  if (auth.loading || auth.user) return <Splash><Mark className="size-12" /><div className="mt-5 h-4 w-40 animate-pulse rounded bg-sidebar-border" /></Splash>;
  return <LoginPanel setupRequired={!!st.data?.setupRequired} cooperativeName={st.data?.cooperativeName} />;
}

import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { LogIn, Eye, EyeOff } from "lucide-react";
import { useLoginWithPassword, getGetCurrentAuthUserQueryKey } from "@workspace/api-client-react";
import { useAuth, clearBusinessCache } from "@/lib/auth";
import { Splash, Mark, darkInput, CoopBadge } from "@/components/auth-visuals";

export function LoginPanel({ cooperativeName }: { cooperativeName?: string }) {
  const qc = useQueryClient();
  const login = useLoginWithPassword();
  const [f, setF] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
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
      <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground"><bdi dir="ltr">GrowerTrace</bdi></h1>
      <CoopBadge name={cooperativeName} />
      <p className="mt-3 text-sm leading-relaxed opacity-75" data-testid="text-login-guidance">ادخل ببريدك الإلكتروني وكلمة المرور الخاصة بحسابك في التعاونية.</p>
      <form onSubmit={submit} className="mt-6 space-y-3" noValidate data-testid="form-login">
        <label className="block text-sm opacity-90" htmlFor="l-email">البريد الإلكتروني</label>
        <input id="l-email" name="username" type="email" dir="ltr" autoComplete="username" className={darkInput} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="input-login-email" />
        <label className="block text-sm opacity-90" htmlFor="l-pass">كلمة المرور</label>
        <div className="relative">
          <input id="l-pass" name="password" type={show ? "text" : "password"} dir="ltr" autoComplete="current-password" className={darkInput + " pl-12"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="input-login-password" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={show} data-testid="button-toggle-password" className="absolute inset-y-0 left-0 grid w-11 place-items-center opacity-70 hover:opacity-100">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
        </div>
        {err && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]" data-testid="text-login-error">{err}</p>}
        <button type="submit" disabled={login.isPending} data-testid="button-login" className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary font-medium text-sidebar-primary-foreground transition hover:brightness-110 disabled:opacity-60"><LogIn className="size-4" />{login.isPending ? "جارٍ الدخول..." : "تسجيل الدخول"}</button>
      </form>
      <p className="mt-4 text-xs leading-relaxed opacity-60" data-testid="text-login-help">الحسابات يُنشئها مدير التعاونية. إن نسيت كلمة المرور اطلب منه رابط إعادة تعيين.</p>
    </Splash>
  );
}

export default function LoginPage() {
  const auth = useAuth();
  const [, nav] = useLocation();
  useEffect(() => { if (auth.user) nav("/"); }, [auth.user, nav]);
  if (auth.loading || auth.user) return <Splash><Mark className="size-12" /><div className="mt-5 h-4 w-40 animate-pulse rounded bg-sidebar-border" /></Splash>;
  return <LoginPanel />;
}

export function SetupRedirect() {
  const [, nav] = useLocation();
  useEffect(() => { nav("/login", { replace: true }); }, [nav]);
  return null;
}

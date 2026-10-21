import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { KeyRound, CheckCircle2, ShieldCheck, RefreshCw, ArrowLeft } from "lucide-react";
import { useCompleteManagerSetup, useGetManagerSetupStatus, getGetManagerSetupStatusQueryKey, getGetCurrentAuthUserQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { Splash, Mark, darkInput, CoopBadge } from "@/components/auth-visuals";

const bytes = (s: string) => new TextEncoder().encode(s).length;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
type K = "name" | "email" | "password" | "confirm";
type Errs = Partial<Record<K | "form", string>>;

/** read #token=... once, then wipe it from the address bar/history; kept only in memory */
function takeFragmentToken(): string {
  const h = window.location.hash;
  if (!h) return "";
  const t = new URLSearchParams(h.slice(1)).get("token") ?? "";
  history.replaceState(history.state, "", window.location.pathname + window.location.search);
  return t;
}

function Header({ name }: { name?: string }) {
  return <><Mark className="size-12" /><h1 className="mt-4 text-2xl font-bold text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></h1><CoopBadge name={name} /></>;
}

export function ManagerSetupPanel({ cooperativeName, setupVerified }: { cooperativeName: string; setupVerified: boolean }) {
  const qc = useQueryClient();
  const [, nav] = useLocation();
  const [fromLink] = useState(takeFragmentToken);
  const [verificationFailed] = useState(() => new URLSearchParams(window.location.search).get("verification") === "failed");
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "" });
  const [err, setErr] = useState<Errs>({});
  const m = useCompleteManagerSetup();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Errs = {};
    const token = fromLink.trim();
    if ((!token && !setupVerified) || (token && !TOKEN_RE.test(token))) er.form = "انتهى التحقق. اضغط التحقق من الهوية ثم حاول مجدداً.";
    if (!f.name.trim()) er.name = "الاسم مطلوب.";
    else if (f.name.trim().length > 200) er.name = "الاسم طويل جداً.";
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim()) || f.email.trim().length > 254) er.email = "أدخل بريداً إلكترونياً صالحاً.";
    if ([...f.password].length < 12) er.password = "كلمة المرور ١٢ حرفاً على الأقل.";
    else if (bytes(f.password) > 72) er.password = "كلمة المرور طويلة جداً (الحد ٧٢ بايت).";
    if (!er.password && f.password !== f.confirm) er.confirm = "كلمتا المرور غير متطابقتين.";
    setErr(er);
    if (Object.keys(er).length) return;
    try {
      await m.mutateAsync({ data: { ...(token ? {token} : {}), name: f.name.trim(), email: f.email.trim(), password: f.password } });
      setF({ name: "", email: "", password: "", confirm: "" });
      // mark stale without refetching now, so the success screen stays until the user moves on
      void qc.invalidateQueries({ queryKey: getGetManagerSetupStatusQueryKey(), refetchType: "none" });
      void qc.invalidateQueries({ queryKey: getGetCurrentAuthUserQueryKey(), refetchType: "none" });
    } catch (x) {
      const st = (x as { status?: number }).status;
      setErr({ form: st === 400 ? "تعذر حفظ الحساب. تحقق من بياناتك؛ إذا انتهت صلاحية التحقق، تحقق من هويتك مجدداً."
        : st === 409 ? "حساب المدير مفعّل مسبقاً أو تغيّرت حالة الإعداد. استخدم تسجيل الدخول."
        : st === 429 ? "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة."
        : "تعذر إكمال التفعيل. تحقق من الاتصال وأعد المحاولة." });
      setF((v) => ({ ...v, password: "", confirm: "" }));
    }
  }

  function toLogin() {
    void qc.invalidateQueries({ queryKey: getGetManagerSetupStatusQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetCurrentAuthUserQueryKey() });
    nav("/login");
  }

  if (m.isSuccess) return (
    <Splash>
      <Header name={cooperativeName} />
      <div className="mt-6" role="status" data-testid="status-setup-done">
        <CheckCircle2 className="size-8 text-[hsl(78_40%_60%)]" />
        <div className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">تم تفعيل حساب المدير</div>
        <p className="mt-2 text-sm leading-relaxed opacity-75">أصبح حسابك مدير {cooperativeName}، وكل السجلات السابقة باقية كما هي. سجّل الدخول الآن بالبريد وكلمة المرور التي اخترتها.</p>
        <button onClick={toLogin} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground" data-testid="button-setup-to-login">إلى تسجيل الدخول</button>
      </div>
    </Splash>
  );

  const verifyHref = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/auth/setup/replit`;
  if (!fromLink && !setupVerified) return (
    <Splash>
      <Header name={cooperativeName} />
      <h2 className="font-display mt-6 text-2xl text-[hsl(36_40%_96%)]">لنفعّل حساب المدير</h2>
      <p className="mt-3 text-sm leading-relaxed opacity-80">تحقّق بحساب Replit الذي استخدمته سابقاً لإدارة التعاونية، ثم اختر بريدك وكلمة مرورك.</p>
      <p className="mt-2 text-xs leading-relaxed opacity-60">هذه الخطوة لمرة واحدة فقط. بيانات التعاونية تبقى كما هي.</p>
      {verificationFailed && <p role="alert" className="mt-4 rounded-lg bg-sidebar-primary/15 p-3 text-xs text-[hsl(352_90%_85%)]">لم نتمكن من تأكيد حساب المدير. حاول بحساب Replit الذي أدار التعاونية سابقاً.</p>}
      <a href={verifyHref} target="_top" className="mt-6 flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sidebar-primary px-3 text-sm font-medium text-sidebar-primary-foreground transition hover:brightness-110" data-testid="button-verify-manager"><ShieldCheck className="size-4" />ابدأ تفعيل حساب المدير<ArrowLeft className="size-4" /></a>
      <p className="mt-4 text-center text-xs opacity-70">لديك حساب مفعّل؟ <Link href="/login" className="text-sidebar-primary hover:underline">تسجيل الدخول</Link></p>
    </Splash>
  );

  const field = (k: K, label: string, props: Record<string, string>) => (
    <div>
      <label className="block text-xs opacity-80" htmlFor={`s-${k}`}>{label}</label>
      <input id={`s-${k}`} className={darkInput + " mt-1"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
        aria-invalid={!!err[k]} aria-describedby={err[k] ? `s-${k}-err` : undefined} data-testid={`input-setup-${k}`} {...props} />
      {err[k] && <p id={`s-${k}-err`} className="mt-1 text-xs text-[hsl(352_90%_85%)]" data-testid={`error-setup-${k}`}>{err[k]}</p>}
    </div>
  );

  return (
    <Splash>
      <Header name={cooperativeName} />
      <div className="mt-5 flex items-center gap-2 text-xs text-[hsl(78_40%_60%)]"><CheckCircle2 className="size-4" />تم التحقق، بقيت بيانات حسابك</div>
      <h2 className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">اختر بيانات الدخول</h2>
      <p className="mt-2 text-xs leading-relaxed opacity-75">ستستخدم البريد وكلمة المرور للدخول بعد الآن.</p>
      <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
        {field("name", "اسم المدير الكامل", { autoComplete: "name" })}
        {field("email", "البريد الإلكتروني للدخول", { type: "email", dir: "ltr", autoComplete: "email" })}
        {field("password", "كلمة المرور (١٢ حرفاً على الأقل)", { type: "password", dir: "ltr", autoComplete: "new-password" })}
        {field("confirm", "تأكيد كلمة المرور", { type: "password", dir: "ltr", autoComplete: "new-password" })}
        {err.form && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]" data-testid="text-setup-error">{err.form}</p>}
        {err.form && <a href={verifyHref} target="_top" className="block text-xs text-sidebar-primary underline">التحقق من الهوية مجدداً</a>}
        <button type="submit" disabled={m.isPending} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground transition hover:brightness-110 disabled:opacity-60" data-testid="button-setup-submit"><KeyRound className="size-4" />{m.isPending ? "جارٍ التفعيل..." : "تفعيل حساب المدير"}</button>
        <p className="text-center text-xs opacity-70">موظف لديه حساب مفعّل؟ <Link href="/login" className="text-sidebar-primary hover:underline" data-testid="link-setup-login">تسجيل الدخول</Link></p>
      </form>
    </Splash>
  );
}

/** /setup route */
export default function SetupPage() {
  const auth = useAuth();
  const anon = !auth.loading && !auth.user;
  const st = useGetManagerSetupStatus({ query: { queryKey: getGetManagerSetupStatusQueryKey(), enabled: anon, retry: 1 } });
  // a signed-in session must never carry a setup token in the URL
  useEffect(() => { if (auth.user && window.location.hash) history.replaceState(history.state, "", window.location.pathname + window.location.search); }, [auth.user]);
  if (auth.loading || (anon && st.isLoading)) return <Splash><Mark className="size-12" /><div className="mt-5 h-4 w-40 animate-pulse rounded bg-sidebar-border" /><div className="mt-3 h-3 w-56 animate-pulse rounded bg-sidebar-border/70" /></Splash>;
  if (auth.user || st.data?.setupRequired === false) return (
    <Splash>
      <Header name={auth.user?.cooperativeName || st.data?.cooperativeName} />
      <div className="mt-6" data-testid="status-setup-complete">
        <CheckCircle2 className="size-7 text-[hsl(78_40%_60%)]" />
        <div className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">حساب المدير مفعّل</div>
        <p className="mt-2 text-sm opacity-75">{auth.user ? "أنت مسجّل الدخول بالفعل. لا حاجة لإعداد إضافي." : "إعداد التعاونية مكتمل. ادخل بحسابك أو اطلب حساب موظف."}</p>
        <Link href={auth.user ? "/" : "/login"} className="mt-5 flex h-11 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground" data-testid="link-setup-continue">{auth.user ? "إلى لوحة التشغيل" : "تسجيل الدخول"}</Link>
      </div>
    </Splash>
  );
  if (st.error || !st.data) return (
    <Splash>
      <Header />
      <div className="font-display mt-6 text-xl">تعذر التحقق من حالة الإعداد</div>
      <button onClick={() => void st.refetch()} className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm text-sidebar-primary-foreground" data-testid="button-retry-setup"><RefreshCw className="size-4" />إعادة المحاولة</button>
    </Splash>
  );
  return <ManagerSetupPanel cooperativeName={st.data.cooperativeName} setupVerified={st.data.setupVerified} />;
}

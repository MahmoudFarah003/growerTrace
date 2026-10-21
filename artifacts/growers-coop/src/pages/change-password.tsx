import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { KeyRound, ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { useChangeOwnPassword } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { Splash, Mark, darkInput } from "@/components/auth-visuals";
import { LoginPanel } from "@/pages/login";

const bytes = (s: string) => new TextEncoder().encode(s).length;
const empty = { current: "", next: "", confirm: "" };

export default function ChangePasswordPage() {
  const auth = useAuth();
  const m = useChangeOwnPassword({});
  const [f, setF] = useState(empty);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  if (auth.loading) return <Splash><Mark className="size-12" /><div className="mt-5 h-4 w-40 animate-pulse rounded bg-sidebar-border" /></Splash>;
  if (auth.error) return <Splash><div className="text-xl">تعذر التحقق من الجلسة</div><button onClick={auth.retry} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm text-sidebar-primary-foreground"><RefreshCw className="size-4" />إعادة المحاولة</button></Splash>;
  if (!auth.user) return <LoginPanel />;
  const user = auth.user;

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk(false);
    if (!f.current || !f.next || !f.confirm) return setErr("املأ الحقول الثلاثة.");
    if (f.next.length < 12) return setErr("كلمة المرور الجديدة يجب أن تكون 12 حرفاً على الأقل.");
    if (bytes(f.next) > 72) return setErr("كلمة المرور الجديدة طويلة جداً (الحد 72 بايت). اختصرها.");
    if (f.next === f.current) return setErr("كلمة المرور الجديدة يجب أن تختلف عن الحالية.");
    if (f.next !== f.confirm) return setErr("تأكيد كلمة المرور لا يطابق الجديدة.");
    try {
      await m.mutateAsync({ data: { currentPassword: f.current, newPassword: f.next } });
      setF(empty); setOk(true);
    } catch (x) {
      const e2 = x as { status?: number; data?: { error?: string } };
      setErr(e2.data?.error || (e2.status === 429 ? "محاولات كثيرة. انتظر قليلاً." : "تعذر تغيير كلمة المرور. أعد المحاولة."));
      setF((v) => ({ ...v, current: "" }));
    }
  }
  const field = (id: keyof typeof empty, label: string, ac: string) => (
    <div>
      <label className="block text-sm opacity-90" htmlFor={"cp-" + id}>{label}</label>
      <input id={"cp-" + id} type="password" dir="ltr" autoComplete={ac} className={darkInput + " mt-1"} value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value })} data-testid={"input-" + (id === "current" ? "current-password" : id === "next" ? "new-password" : "confirm-password")} />
    </div>
  );
  return (
    <Splash>
      <KeyRound className="size-10 text-sidebar-primary" />
      <h1 className="mt-4 text-2xl font-bold text-foreground">تغيير كلمة المرور</h1>
      <p className="mt-2 text-sm opacity-75" data-testid="text-account-identity">{user.name} · <bdi dir="ltr">{user.email}</bdi></p>
      {ok && <div role="status" className="mt-5 flex gap-2 rounded-lg border border-sidebar-primary/40 bg-sidebar-primary/10 p-3 text-sm" data-testid="status-password-changed"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-sidebar-primary" /><span>تم تغيير كلمة المرور. ما زلت مسجلاً هنا، وأُنهيت جلساتك على الأجهزة الأخرى.</span></div>}
      <form onSubmit={submit} noValidate className="mt-6 space-y-3" data-testid="form-change-password">
        <input type="email" name="username" autoComplete="username" value={user.email ?? ""} readOnly hidden />
        {field("current", "كلمة المرور الحالية", "current-password")}
        {field("next", "كلمة المرور الجديدة", "new-password")}
        {field("confirm", "تأكيد كلمة المرور الجديدة", "new-password")}
        <p className="text-xs opacity-60">12 حرفاً على الأقل، ومختلفة عن الحالية.</p>
        {err && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]" data-testid="text-change-password-error">{err}</p>}
        <button type="submit" disabled={m.isPending} data-testid="button-change-password" className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary font-medium text-sidebar-primary-foreground hover:brightness-110 disabled:opacity-60"><KeyRound className="size-4" />{m.isPending ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}</button>
      </form>
      <Link href="/" className="mt-4 flex h-11 items-center justify-center gap-2 rounded-lg border border-sidebar-border text-sm" data-testid="link-back-home"><ArrowRight className="size-4" />العودة للرئيسية</Link>
    </Splash>
  );
}

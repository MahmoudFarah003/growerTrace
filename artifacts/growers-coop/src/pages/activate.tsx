import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { KeyRound, CheckCircle2, AlertTriangle } from "lucide-react";
import { useCompleteAccountPassword } from "@workspace/api-client-react";
import { Splash, Mark, darkInput } from "@/components/auth-visuals";

const bytes = (s: string) => new TextEncoder().encode(s).length;

export default function Activate() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "");
  // strip the token from the address bar & history immediately
  useEffect(() => { if (window.location.hash) history.replaceState(null, "", window.location.pathname); }, []);
  const done = useCompleteAccountPassword();
  const [f, setF] = useState({ a: "", b: "" });
  const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (f.a.length < 12) return setErr("كلمة المرور ١٢ حرفاً على الأقل.");
    if (f.a.length > 128 || bytes(f.a) > 72) return setErr("كلمة المرور طويلة جداً (الحد ٧٢ بايت).");
    if (f.a !== f.b) return setErr("كلمتا المرور غير متطابقتين.");
    try { await done.mutateAsync({ data: { token, password: f.a } }); }
    catch { setErr("الرابط غير صالح أو منتهي أو استُخدم من قبل. اطلب رابطاً جديداً من مدير التعاونية."); }
  }
  return (
    <Splash>
      <Mark className="size-12" />
      <h1 className="mt-4 text-2xl font-bold text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></h1>
      <div className="font-display mt-1 text-sm text-sidebar-primary">تعاونية تل الرمانة</div>
      {!token ? (
        <div className="mt-6" data-testid="status-no-token">
          <AlertTriangle className="size-6 text-sidebar-primary" />
          <p className="mt-2 text-sm opacity-80">الرابط ناقص. افتح رابط التفعيل كما وصلك من المدير دون تعديل.</p>
          <Link href="/" className="mt-4 inline-block text-sm text-sidebar-primary hover:underline">إلى تسجيل الدخول</Link>
        </div>
      ) : done.isSuccess ? (
        <div className="mt-6" data-testid="status-activated">
          <CheckCircle2 className="size-7 text-[hsl(78_40%_60%)]" />
          <div className="font-display mt-2 text-xl text-[hsl(36_40%_96%)]">تم حفظ كلمة المرور</div>
          <p className="mt-2 text-sm opacity-75">يمكنك الآن الدخول ببريدك الإلكتروني وكلمة المرور الجديدة.</p>
          <Link href="/" className="mt-5 flex h-11 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground" data-testid="link-to-login">تسجيل الدخول</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-3" noValidate>
          <div className="font-display text-lg text-[hsl(36_40%_96%)]">اختر كلمة مرور لحسابك</div>
          <p className="text-xs opacity-60">١٢ حرفاً على الأقل. الرابط صالح لمرة واحدة.</p>
          <input type="password" dir="ltr" autoComplete="new-password" aria-label="كلمة المرور" placeholder="كلمة المرور" className={darkInput} value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} data-testid="input-new-password" />
          <input type="password" dir="ltr" autoComplete="new-password" aria-label="تأكيد كلمة المرور" placeholder="تأكيد كلمة المرور" className={darkInput} value={f.b} onChange={(e) => setF({ ...f, b: e.target.value })} data-testid="input-confirm-password" />
          {err && <p role="alert" className="rounded-md bg-sidebar-primary/15 px-3 py-2 text-xs text-[hsl(352_90%_85%)]">{err}</p>}
          <button type="submit" disabled={done.isPending} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground disabled:opacity-60" data-testid="button-set-password"><KeyRound className="size-4" />{done.isPending ? "جارٍ الحفظ..." : "حفظ كلمة المرور"}</button>
        </form>
      )}
    </Splash>
  );
}

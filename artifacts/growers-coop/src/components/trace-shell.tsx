import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LayoutGrid, Users, Truck, Scale, Wallet, Ship, Building2, ShieldCheck, ScrollText, Menu, LogOut, Hourglass, RefreshCw, ShieldOff } from "lucide-react";
import { useGetTraceState, getGetTraceStateQueryKey, useGetManagerSetupStatus, getGetManagerSetupStatusQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth";
import { Splash, Mark } from "@/components/auth-visuals";
import { LoginPanel } from "@/pages/login";
import { ManagerSetupPanel } from "@/pages/setup";

export { Splash, Mark, darkInput } from "@/components/auth-visuals";
import { TraceProvider, roleLabel, can, permLabel, type Perm } from "@/lib/trace";
import { Btn, Skeleton } from "@/components/trace-ui";
import { cn } from "@/lib/utils";

const mainNav: { href: string; label: string; icon: typeof LayoutGrid }[] = [
  { href: "/deliveries", label: "تسجيل تسليم", icon: Truck },
  { href: "/payments", label: "الدفعات", icon: Wallet },
  { href: "/shipments", label: "التتبع", icon: Ship },
  { href: "/", label: "لوحة المتابعة", icon: LayoutGrid },
];

const toolNav: { href: string; label: string; icon: typeof LayoutGrid; perm?: Perm[] }[] = [
  { href: "/growers", label: "المزارعون", icon: Users },
  { perm: ["approval", "finance"], href: "/pricing", label: "الأسعار المعتمدة", icon: Scale },
  { perm: ["shipping"], href: "/buyers", label: "المشترون", icon: Building2 },
  { perm: ["admin"], href: "/staff", label: "الحساب والموظفون", icon: ShieldCheck },
  { perm: ["admin"], href: "/audit", label: "سجل التدقيق", icon: ScrollText },
];

function Pending() {
  const { user, logout, retry } = useAuth();
  return (
    <Splash>
      <Hourglass className="size-10 text-sidebar-primary" />
      <h1 className="font-display mt-4 text-2xl text-foreground">الحساب بانتظار موافقة المدير</h1>
      <p className="mt-3 text-sm leading-relaxed opacity-75">
        {user ? <>مرحباً {user.name || user.email}. </> : null}
        لا يمكنك الوصول إلى أي بيانات تشغيلية بعد. يجب أن يتحقق مدير التعاونية من هويتك ويعيّن دورك وصلاحياتك؛ تواصل معه مباشرة ثم اضغط تحقق مجدداً.
      </p>
      <div className="mt-6 flex gap-2">
        <button onClick={retry} data-testid="button-reload" className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground"><RefreshCw className="size-4" />تحقق مجدداً</button>
        <button onClick={() => void logout()} data-testid="button-logout-pending" className="flex h-10 items-center gap-2 rounded-lg border border-sidebar-border px-4 text-sm"><LogOut className="size-4" />خروج</button>
      </div>
    </Splash>
  );
}

/** route-level protection: renders a locked panel instead of the page if no permission */
export function Guard({ perm, children }: { perm: Perm[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!can(user, ...perm)) return (
    <div className="rise mx-auto mt-10 max-w-md rounded-xl border bg-card p-8 text-center" data-testid="status-forbidden">
      <ShieldOff className="mx-auto size-8 text-primary" />
      <div className="font-display mt-3 text-xl">هذه الصفحة خارج صلاحياتك</div>
      <p className="mt-2 text-sm text-muted-foreground">تتطلب: {perm.map((p) => permLabel[p]).join(" أو ")}. اطلبها من مدير التعاونية.</p>
      <Link href="/" className="mt-4 inline-block text-sm text-primary hover:underline">العودة للوحة المتابعة</Link>
    </div>
  );
  return <>{children}</>;
}

export function TraceShell({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.loading) return loadingSplash;
  if (auth.error) return <Splash><div className="font-display text-xl">تعذر التحقق من الجلسة</div><button onClick={auth.retry} data-testid="button-retry-auth" className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm text-sidebar-primary-foreground"><RefreshCw className="size-4" />إعادة المحاولة</button></Splash>;
  if (!auth.user) return <AnonGate />;
  if (!can(auth.user, "read")) return <Pending />;
  return <Shell key={auth.user.id}>{children}</Shell>;
}

const loadingSplash = <Splash><Mark className="size-12" /><div className="mt-5 h-4 w-40 animate-pulse rounded bg-sidebar-border" /><div className="mt-3 h-3 w-56 animate-pulse rounded bg-sidebar-border/70" /></Splash>;

/** anonymous visitors: manager activation first while the existing cooperative has no active manager */
function AnonGate() {
  const st = useGetManagerSetupStatus({ query: { queryKey: getGetManagerSetupStatusQueryKey(), retry: 1, staleTime: 15000 } });
  if (st.isLoading) return loadingSplash;
  if (st.error || !st.data) return <Splash><div className="font-display text-xl">تعذر التحقق من حالة التعاونية</div><p className="mt-2 text-sm opacity-70">لا يمكن تحديد ما إذا كان حساب المدير مفعّلاً. تحقق من الاتصال.</p><button onClick={() => void st.refetch()} data-testid="button-retry-setup-status" className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm text-sidebar-primary-foreground"><RefreshCw className="size-4" />إعادة المحاولة</button><Link href="/login" className="mt-3 block text-center text-xs text-sidebar-primary hover:underline" data-testid="link-login-fallback">لدي حساب — تسجيل الدخول</Link></Splash>;
  if (st.data.setupRequired) return <ManagerSetupPanel cooperativeName={st.data.cooperativeName} setupVerified={st.data.setupVerified} />;
  return <LoginPanel setupRequired={false} cooperativeName={st.data.cooperativeName} />;
}

function Shell({ children }: { children: ReactNode }) {
  const { user, logout, loggingOut } = useAuth();
  const [loc] = useLocation();
  const independentReport = loc === "/" || loc === "/shipments" || loc === "/payments" || loc.startsWith("/payments/");
  const q = useGetTraceState({ query: { queryKey: getGetTraceStateQueryKey(), enabled: !independentReport, refetchInterval: independentReport ? false : 30000, retry: false } });
  const [open, setOpen] = useState(false);
  const tools = toolNav.filter((n) => !n.perm || can(user, ...n.perm));
  const isOn = (href: string) => href === "/" ? loc === "/" : loc === href || loc.startsWith(href + "/");
  const side = (
    <div className="flex h-full flex-col border-l border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 px-5 py-6">
        <Mark className="size-11" />
        <div><div className="text-xl font-bold leading-tight"><bdi dir="ltr">GrowerTrace</bdi></div><div className="mt-0.5 text-sm text-muted-foreground">{user?.cooperativeName || "تعاونية تل الرمانة"}</div></div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3" aria-label="التنقل الرئيسي">
        <div className="space-y-1.5">
          {mainNav.map((n) => {
            const on = isOn(n.href);
            return (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} data-testid={`link-nav-${n.href.slice(1) || "home"}`} aria-current={on ? "page" : undefined}
                className={cn("flex min-h-14 items-center gap-3 rounded-xl px-4 text-lg font-semibold transition-colors", on ? "bg-primary text-primary-foreground" : "hover:bg-sidebar-accent")}>
                <n.icon className="size-6" />{n.label}
              </Link>
            );
          })}
        </div>
        {tools.length > 0 && (
          <div className="mt-8 border-t border-sidebar-border pt-4" aria-label="أدوات إضافية">
            <div className="mb-2 px-3 text-xs font-medium text-muted-foreground">أدوات إضافية</div>
            {tools.map((n) => {
              const on = isOn(n.href);
              return (
                <Link key={n.href} href={n.href} onClick={() => setOpen(false)} data-testid={`link-nav-${n.href.slice(1)}`} aria-current={on ? "page" : undefined}
                  className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors", on ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}>
                  <n.icon className="size-4" />{n.label}
                </Link>
              );
            })}
          </div>
        )}
      </nav>
      {user && (
        <div className="m-3 rounded-xl border border-sidebar-border bg-card p-4 text-sm">
          <div className="font-medium text-foreground" data-testid="text-current-user">{user.name}</div>
          <div className="mt-0.5 text-xs text-muted-foreground"><bdi dir="ltr">{user.email}</bdi> · {roleLabel[user.role]}</div>
          <button onClick={() => void logout()} disabled={loggingOut} data-testid="button-signout" className="mt-3 inline-flex min-h-10 items-center gap-2 font-medium text-primary hover:underline disabled:opacity-50"><LogOut className="size-4" />{loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}</button>
        </div>
      )}
    </div>
  );

  return (
    <div dir="rtl" className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-72 lg:block">{side}</aside>
      <div className={cn("fixed inset-0 z-40 bg-[hsl(150_20%_10%/.5)] transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} onClick={() => setOpen(false)} />
      <aside className={cn("fixed inset-y-0 right-0 z-50 w-72 transition-transform duration-300 lg:hidden", open ? "translate-x-0" : "translate-x-full")}>{side}</aside>
      <div className="lg:pr-72">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/85 px-3 py-2 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} data-testid="button-menu" aria-label="القائمة" className="grid size-12 place-items-center rounded-xl hover:bg-muted"><Menu className="size-6" /></button>
          <div><div className="font-bold leading-tight"><bdi dir="ltr">GrowerTrace</bdi></div><div className="mt-0.5 text-xs text-muted-foreground">{user?.cooperativeName || "تعاونية تل الرمانة"}</div></div>
        </div>
        <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t bg-card/95 backdrop-blur lg:hidden" aria-label="التنقل السريع">
          {mainNav.map((n) => { const on = isOn(n.href); return (
            <Link key={n.href} href={n.href} data-testid={`link-tab-${n.href.slice(1) || "home"}`} aria-current={on ? "page" : undefined} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold", on ? "text-primary" : "text-muted-foreground")}>
              <n.icon className="size-6" />{n.label}
            </Link>); })}
        </nav>
        <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 md:px-8 md:pt-8 lg:pb-8">
          {independentReport ? children : q.isLoading ? <Skeleton /> : q.data ? (
            <TraceProvider state={q.data} refetch={() => void q.refetch()}>{children}</TraceProvider>
          ) : (
            <div className="rounded-xl border border-destructive/30 bg-card p-8 text-center" role="alert">
              <div className="font-display text-xl">تعذر تحميل السجلات</div>
              <p className="mt-1 text-sm text-muted-foreground">{(q.error as Error | null)?.message}</p>
              <Btn className="mt-4" onClick={() => void q.refetch()} data-testid="button-retry"><RefreshCw className="size-4" />إعادة المحاولة</Btn>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

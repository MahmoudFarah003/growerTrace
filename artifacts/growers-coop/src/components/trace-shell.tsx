import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LayoutGrid, Users, Truck, Scale, Wallet, Ship, Building2, ShieldCheck, ScrollText, Menu, LogOut, LogIn, Hourglass, RefreshCw } from "lucide-react";
import { useGetTraceState, getGetTraceStateQueryKey } from "@workspace/api-client-react";
import { TraceProvider, roleLabel } from "@/lib/trace";
import { Btn, Skeleton } from "@/components/trace-ui";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/", label: "لوحة التشغيل", icon: LayoutGrid },
  { href: "/growers", label: "المزارعون", icon: Users },
  { href: "/deliveries", label: "التوريدات", icon: Truck },
  { href: "/pricing", label: "الأسعار المعتمدة", icon: Scale },
  { href: "/payments", label: "المستحقات والدفعات", icon: Wallet },
  { href: "/shipments", label: "الشحنات", icon: Ship },
  { href: "/buyers", label: "المشترون", icon: Building2 },
  { href: "/staff", label: "الفريق والصلاحيات", icon: ShieldCheck },
  { href: "/audit", label: "سجل التدقيق", icon: ScrollText },
];

function Mark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <path d="M17 7h6l-1 4h-4z" fill="hsl(78 30% 50%)" />
      <circle cx="20" cy="23" r="13" fill="hsl(352 72% 56%)" />
      {[[15, 20], [21, 18], [26, 22], [17, 27], [23, 28]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="hsl(350 80% 85%)" />)}
    </svg>
  );
}

function Splash({ children }: { children: ReactNode }) {
  return (
    <div dir="rtl" className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-sidebar px-4 text-sidebar-foreground">
      <div className="pointer-events-none absolute -left-32 -top-32 size-[28rem] rounded-full bg-sidebar-primary/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-20 size-[30rem] rounded-full bg-[hsl(78_30%_40%/.18)] blur-3xl" />
      <div className="rise relative w-full max-w-md rounded-2xl border border-sidebar-border bg-sidebar-accent/50 p-8 backdrop-blur">{children}</div>
    </div>
  );
}

function useAuthUser() {
  const [u, setU] = useState(null as null | { firstName?: string; lastName?: string; email?: string });
  useEffect(() => { fetch("/api/auth/user", { credentials: "include" }).then((r) => r.ok ? r.json() : null).then((j) => setU(j?.user ?? null)).catch(() => setU(null)); }, []);
  return u;
}

function Login() {
  return (
    <Splash>
      <Mark className="size-14" />
      <h1 className="mt-5 text-3xl font-bold tracking-tight text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></h1>
      <div className="font-display mt-2 text-base text-sidebar-primary">تعاونية تل الرمانة</div>
      <p className="mt-3 text-sm leading-relaxed opacity-75">سجل تشغيلي واحد للفريق: من ميزان الاستلام إلى التقييم والسعر المعتمد ثم المستحقات والشحن — كل خطوة باسم من قام بها.</p>
      <a href="/api/login?returnTo=/" data-testid="link-login" className="mt-7 flex h-11 items-center justify-center gap-2 rounded-lg bg-sidebar-primary font-medium text-sidebar-primary-foreground transition hover:brightness-110"><LogIn className="size-4" />تسجيل الدخول</a>
      <p className="mt-4 text-xs opacity-50">أول من يسجّل الدخول يصبح مديراً؛ البقية ينتظرون تعيين الصلاحية.</p>
    </Splash>
  );
}

function Pending() {
  const u = useAuthUser();
  return (
    <Splash>
      <Hourglass className="size-10 text-sidebar-primary" />
      <h1 className="font-display mt-4 text-2xl text-[hsl(36_40%_96%)]">بانتظار تعيين الصلاحية</h1>
      <p className="mt-3 text-sm leading-relaxed opacity-75">
        {u ? <>مرحباً {[u.firstName, u.lastName].filter(Boolean).join(" ") || u.email}. </> : null}
        تم تسجيل حسابك. اطلب من مدير التعاونية تعيين دورك (استلام، تقييم، محاسبة أو شحن) من صفحة الفريق، ثم حدّث الصفحة.
      </p>
      <div className="mt-6 flex gap-2">
        <button onClick={() => location.reload()} data-testid="button-reload" className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-sidebar-primary text-sm font-medium text-sidebar-primary-foreground"><RefreshCw className="size-4" />تحقق مجدداً</button>
        <a href="/api/logout" data-testid="link-logout" className="flex h-10 items-center gap-2 rounded-lg border border-sidebar-border px-4 text-sm"><LogOut className="size-4" />خروج</a>
      </div>
    </Splash>
  );
}

export function TraceShell({ children }: { children: ReactNode }) {
  const q = useGetTraceState({ query: { queryKey: getGetTraceStateQueryKey(), refetchInterval: 30000, retry: false } });
  const [loc] = useLocation();
  const [open, setOpen] = useState(false);
  const status = (q.error as { status?: number } | null)?.status;
  if (status === 401) return <Login />;
  if (status === 403) return <Pending />;
  if (q.data?.currentUser.role === "pending") return <Pending />;

  const user = q.data?.currentUser;
  const side = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 px-5 py-5">
        <Mark />
        <div><div className="text-lg font-bold leading-tight text-[hsl(36_40%_96%)]"><bdi dir="ltr">GrowerTrace</bdi></div><div className="mt-1 text-xs opacity-70">تعاونية تل الرمانة</div></div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3" aria-label="التنقل الرئيسي">
        {nav.map((n) => {
          const on = n.href === "/" ? loc === "/" : loc.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} data-testid={`link-nav-${n.href.slice(1) || "home"}`} aria-current={on ? "page" : undefined}
              className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors", on ? "bg-sidebar-accent text-sidebar-accent-foreground" : "opacity-75 hover:bg-sidebar-accent/60 hover:opacity-100")}>
              <span className={cn("absolute right-0 top-2 bottom-2 w-1 rounded-l bg-sidebar-primary transition-transform", on ? "scale-y-100" : "scale-y-0")} />
              <n.icon className="size-4" />{n.label}
            </Link>
          );
        })}
      </nav>
      {user && (
        <div className="m-3 rounded-lg border border-sidebar-border p-3 text-xs">
          <div className="font-medium text-[hsl(36_40%_96%)]" data-testid="text-current-user">{user.name}</div>
          <div className="mt-0.5 opacity-60">{roleLabel[user.role]}</div>
          <a href="/api/logout" data-testid="link-signout" className="mt-2 inline-flex items-center gap-1.5 text-sidebar-primary hover:underline"><LogOut className="size-3" />تسجيل الخروج</a>
        </div>
      )}
    </div>
  );

  return (
    <div dir="rtl" className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-60 lg:block">{side}</aside>
      <div className={cn("fixed inset-0 z-40 bg-[hsl(346_40%_10%/.5)] transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} onClick={() => setOpen(false)} />
      <aside className={cn("fixed inset-y-0 right-0 z-50 w-64 transition-transform duration-300 lg:hidden", open ? "translate-x-0" : "translate-x-full")}>{side}</aside>
      <div className="lg:pr-60">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/85 px-4 py-2.5 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} data-testid="button-menu" aria-label="القائمة" className="rounded-md p-2 hover:bg-muted"><Menu className="size-5" /></button>
          <div><div className="font-bold leading-tight"><bdi dir="ltr">GrowerTrace</bdi></div><div className="mt-0.5 text-xs text-muted-foreground">تعاونية تل الرمانة</div></div>
        </div>
        <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
          {q.isLoading ? <Skeleton /> : q.data ? (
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

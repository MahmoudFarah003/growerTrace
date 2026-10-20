import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LayoutGrid, Sprout, Receipt, Users, Package, Menu, RotateCcw, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { resetDemo } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/", label: "نظرة عامة", icon: LayoutGrid },
  { href: "/crops", label: "الحصاد", icon: Sprout },
  { href: "/sales", label: "المبيعات", icon: Receipt },
  { href: "/members", label: "الأعضاء", icon: Users },
  { href: "/inventory", label: "المخزون", icon: Package },
];

function Mark() {
  return (
    <svg viewBox="0 0 40 40" className="size-9" aria-hidden>
      <path d="M17 7h6l-1 4h-4z" fill="hsl(78 30% 50%)" />
      <circle cx="20" cy="23" r="13" fill="hsl(352 72% 56%)" />
      {[[15, 20], [21, 18], [26, 22], [17, 27], [23, 28]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="hsl(350 80% 85%)" />)}
    </svg>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [open, setOpen] = useState(false);
  const [reset, setReset] = useState(false);
  const { toast } = useToast();

  const side = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 px-5 py-5">
        <Mark />
        <div><div className="font-display text-lg leading-tight text-[hsl(36_40%_96%)]">تل الرمانة</div><div className="text-xs opacity-60">تعاونية المزارعين</div></div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {nav.map((n) => {
          const on = n.href === "/" ? loc === "/" : loc.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} data-testid={`link-nav-${n.href.slice(1) || "home"}`}
              className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors", on ? "bg-sidebar-accent text-sidebar-accent-foreground" : "opacity-75 hover:bg-sidebar-accent/60 hover:opacity-100")}>
              <span className={cn("absolute right-0 top-2 bottom-2 w-1 rounded-l bg-sidebar-primary transition-transform", on ? "scale-y-100" : "scale-y-0")} />
              <n.icon className="size-4 transition-transform group-hover:scale-110" />{n.label}
            </Link>
          );
        })}
      </nav>
      <div className="m-3 rounded-lg border border-sidebar-border p-3 text-xs leading-relaxed opacity-80">
        <div className="mb-1 flex items-center gap-1.5 font-medium"><Info className="size-3.5" />بيانات تجريبية</div>
        السجلات أمثلة محفوظة في هذا المتصفح فقط، ولا تُرسل إلى أي خادم.
        <button onClick={() => setReset(true)} data-testid="button-reset-demo" className="mt-2 flex items-center gap-1.5 text-sidebar-primary hover:underline"><RotateCcw className="size-3" />استعادة البيانات الأصلية</button>
      </div>
    </div>
  );

  return (
    <div dir="rtl" className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-60 lg:block">{side}</aside>
      <div className={cn("fixed inset-0 z-40 bg-[hsl(346_40%_10%/.5)] transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} onClick={() => setOpen(false)} />
      <aside className={cn("fixed inset-y-0 right-0 z-50 w-64 transition-transform duration-300 lg:hidden", open ? "translate-x-0" : "translate-x-full")}>{side}</aside>

      <div className="lg:pr-60">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/85 px-4 py-2.5 backdrop-blur lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)} data-testid="button-menu" aria-label="القائمة"><Menu className="size-5" /></Button>
          <span className="font-display">تعاونية تل الرمانة</span>
        </div>
        <div className="border-b border-primary/15 bg-accent/60 px-4 py-2 text-center text-xs text-accent-foreground md:px-8" data-testid="text-demo-notice">
          نسخة أولى ببيانات تجريبية — كل ما تضيفه يُحفظ محلياً في متصفحك ولا يُشارك مع بقية الأعضاء.
        </div>
        <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>

      <AlertDialog open={reset} onOpenChange={setReset}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="font-display">استعادة البيانات التجريبية؟</AlertDialogTitle>
            <AlertDialogDescription>ستُستبدل كل السجلات في هذا المتصفح بالأمثلة الأصلية، وتضيع أي تعديلات أجريتها.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogAction data-testid="button-confirm-reset" onClick={() => { resetDemo(); toast({ title: "أُعيدت البيانات التجريبية" }); }}>استعادة</AlertDialogAction>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

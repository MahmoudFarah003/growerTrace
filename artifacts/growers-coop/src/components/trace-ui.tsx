import type { ReactNode, ButtonHTMLAttributes } from "react";
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusLabel } from "@/lib/trace";

export const inputCls = "h-10 w-full rounded-md border border-input bg-card px-3 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-primary disabled:opacity-60";

export function PageHead({ kicker, title, sub, action }: { kicker: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <header className="rise mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-primary/10 pb-5">
      <div>
        <div className="mb-1 text-xs font-medium tracking-wide text-primary">{kicker}</div>
        <h1 className="font-display text-3xl leading-tight md:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </header>
  );
}

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children}
      {error ? <p id={`${id}-err`} role="alert" className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function Panel({ title, children, className, aside }: { title?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={cn("rise rounded-xl border border-card-border bg-card p-5 shadow-[0_1px_0_hsl(350_40%_30%/.06),0_12px_30px_-22px_hsl(350_50%_25%/.35)]", className)}>
      {title && <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-display text-lg">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

export function Empty({ title, body, href, cta }: { title: string; body: string; href?: string; cta?: string }) {
  return (
    <div className="seed-dots rounded-xl border border-dashed border-primary/25 px-6 py-10 text-center" data-testid="state-empty">
      <svg viewBox="0 0 40 40" className="mx-auto mb-3 size-10 opacity-70" aria-hidden><circle cx="20" cy="22" r="12" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.5" strokeDasharray="3 3" /><path d="M17 8h6l-1 4h-4z" fill="hsl(78 30% 50%)" /></svg>
      <div className="font-display text-lg">{title}</div>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{body}</p>
      {href && cta && <Link href={href} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">{cta}<ArrowLeft className="size-4" /></Link>}
    </div>
  );
}

const tone: Record<string, string> = {
  received: "bg-muted text-foreground/80", evaluated: "bg-[hsl(36_80%_90%)] text-[hsl(30_70%_28%)]", approved: "bg-secondary text-secondary-foreground",
  preparing: "bg-muted text-foreground/80", shipped: "bg-[hsl(36_80%_90%)] text-[hsl(30_70%_28%)]", delivered: "bg-secondary text-secondary-foreground",
};
export function Status({ s }: { s: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", tone[s])} data-testid={`status-${s}`}><span className="size-1.5 rounded-full bg-current opacity-70" />{statusLabel[s] ?? s}</span>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead><tr className="border-b text-right text-xs text-muted-foreground">{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border/70">{children}</tbody>
      </table>
    </div>
  );
}

export function Btn({ children, className, variant = "primary", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  return <button {...p} className={cn("inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-50",
    variant === "primary" ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border border-primary/25 text-primary hover:bg-accent", className)}>{children}</button>;
}

export function Skeleton() {
  return <div className="space-y-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}</div>;
}

export function Historical({ className }: { className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border border-dashed border-[hsl(30_50%_45%)] bg-[hsl(36_60%_94%)] px-2 py-0.5 text-[11px] font-medium text-[hsl(30_60%_30%)]", className)} data-testid="tag-historical">سجل تاريخي</span>;
}
export function Unknown() {
  return <span className="text-xs italic text-muted-foreground">غير معروف</span>;
}

export const GRADE_LABEL = "درجة الجودة";
export const GRADE_MISSING = "غير مصنّفة";
export const GRADE_HELPER = "A / B / C";
export const gradeText = (g: string | null | undefined) => (g == null || String(g).trim() === "" ? GRADE_MISSING : String(g));
export function GradeDisplay({ grade, className }: { grade: string | null | undefined; className?: string }) {
  if (grade == null || String(grade).trim() === "")
    return <span className={cn("grade-missing inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium", className)} data-testid="badge-grade-missing">{GRADE_MISSING}</span>;
  return <span className={className}>{grade}</span>;
}
export function GradeHelper({ className }: { className?: string }) {
  return <span dir="ltr" className={cn("grade-helper block text-[11px] font-normal text-muted-foreground", className)} data-testid="text-grade-helper">{GRADE_HELPER}</span>;
}

import type { ReactNode } from "react";

export function Mark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <path d="M17 7h6l-1 4h-4z" fill="hsl(78 30% 50%)" />
      <circle cx="20" cy="23" r="13" fill="hsl(352 72% 56%)" />
      {[[15, 20], [21, 18], [26, 22], [17, 27], [23, 28]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="hsl(350 80% 85%)" />)}
    </svg>
  );
}

export function Splash({ children }: { children: ReactNode }) {
  return (
    <div dir="rtl" className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-sidebar px-4 text-sidebar-foreground">
      <div className="pointer-events-none absolute -left-32 -top-32 size-[28rem] rounded-full bg-sidebar-primary/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-20 size-[30rem] rounded-full bg-[hsl(78_30%_40%/.18)] blur-3xl" />
      <div className="rise relative w-full max-w-md rounded-2xl border border-sidebar-border bg-sidebar-accent/50 p-8 backdrop-blur">{children}</div>
    </div>
  );
}

export const darkInput = "h-11 w-full rounded-lg border border-sidebar-border bg-sidebar/60 px-3 text-sm text-[hsl(36_40%_96%)] outline-none focus:border-sidebar-primary";


/** preserved existing-cooperative indicator */
export function CoopBadge({ name }: { name?: string }) {
  return <div className="font-display mt-2 text-base text-sidebar-primary" data-testid="text-coop-name">{name || "تعاونية تل الرمانة"}</div>;
}

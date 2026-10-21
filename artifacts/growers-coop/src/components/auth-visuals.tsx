import { Leaf } from "lucide-react";
import type { ReactNode } from "react";

export function Mark({ className = "size-9" }: { className?: string }) {
  return <span className={`grid shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground ${className}`} aria-hidden><Leaf className="size-[60%]" /></span>;
}

export function Splash({ children }: { children: ReactNode }) {
  return (
    <div dir="rtl" className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-sidebar px-4 text-sidebar-foreground">
            <div className="rise relative w-full max-w-md rounded-2xl border border-sidebar-border bg-card p-8 shadow-sm">{children}</div>
    </div>
  );
}

export const darkInput = "h-11 w-full rounded-lg border border-sidebar-border bg-background px-3 text-sm text-foreground outline-none focus:border-sidebar-primary";


/** preserved existing-cooperative indicator */
export function CoopBadge({ name }: { name?: string }) {
  return <div className="font-display mt-2 text-base text-sidebar-primary" data-testid="text-coop-name">{name || "تعاونية تل الرمانة"}</div>;
}

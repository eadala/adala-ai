import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Canonical page chrome for workspace pilot pages (dashboard / cases).
 * One title row + optional description + trailing actions — no decorative cards.
 */
export function PageChrome({
  title,
  description,
  actions,
  className,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between pb-1 border-b border-border/60 mb-1",
        className,
      )}
    >
      <div className="min-w-0 space-y-1 pb-2">
        <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">
            {description}
          </p>
        ) : null}
        {children}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0 pb-2">{actions}</div>
      ) : null}
    </header>
  );
}

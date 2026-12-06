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
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-1",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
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
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      ) : null}
    </header>
  );
}

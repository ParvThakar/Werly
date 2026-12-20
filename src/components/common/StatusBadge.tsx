import type { ReactNode } from "react";

type StatusTone = "neutral" | "ready" | "warning" | "planned";

interface StatusBadgeProps {
  tone?: StatusTone;
  children: ReactNode;
}

export function StatusBadge({ tone = "neutral", children }: StatusBadgeProps) {
  return <span className={`werly-badge werly-badge-${tone}`}>{children}</span>;
}

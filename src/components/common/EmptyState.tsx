import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  note?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  note,
}: EmptyStateProps) {
  return (
    <section className="werly-empty" aria-label={title}>
      <div className="werly-empty-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.7} />
      </div>
      <h2 className="werly-empty-title">{title}</h2>
      <p className="werly-empty-description">{description}</p>
      {note && <p className="werly-empty-note">{note}</p>}
    </section>
  );
}

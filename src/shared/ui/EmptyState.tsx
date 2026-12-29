import type { ReactNode } from "react";

export interface EmptyStateProps {
  /** One icon. */
  icon: ReactNode;
  title: string;
  /** The title is the heading of the page, when nothing else on it is. */
  heading?: boolean;
  description?: string;
  /** Usually one Button. */
  action?: ReactNode;
}

/** What a list shows when it has nothing: why, and what to do next. Flat, so it can sit in a Card or on the page. */
export function EmptyState({ icon, title, heading, description, action }: EmptyStateProps) {
  const Title = heading ? "h1" : "p";
  return (
    <div className="grid justify-items-center px-4 py-6 text-center">
      <span aria-hidden className="mb-3 grid size-12 place-items-center rounded-full bg-(--flat-chip) text-(--glass-accent-ink) [&_svg]:size-6">{icon}</span>
      <Title className="font-semibold">{title}</Title>
      {description && <p className="mt-1 max-w-xs text-sm text-(--text-2)">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

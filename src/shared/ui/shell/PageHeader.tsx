import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: string;
  /** A tile before the title, and a line under it: for the page of one thing, such as a hub. */
  icon?: ReactNode;
  note?: ReactNode;
  /** Buttons for the whole page. On a phone they are in a row of their own under the title. */
  actions?: ReactNode;
}

/** The first thing on every screen of the app: its title and its buttons, under the bar and scrolling with the page. */
export function PageHeader({ title, icon, note, actions }: PageHeaderProps) {
  return (
    <div className="mb-3 flex flex-col gap-3 md:mb-4 md:min-h-11 md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {icon}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[25px] leading-8 font-extrabold tracking-[-.025em] md:text-[30px] md:leading-[38px]">{title}</h1>
          {note && <p className="truncate text-sm text-(--text-2)">{note}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

import type { ReactNode } from "react";

/** One part of the playground: a heading, a line about it, and the examples. */
export function Section({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="text-xl leading-7 font-bold">{title}</h2>
      <p className="mt-0.5 mb-5 max-w-prose text-pretty text-sm text-(--text-2)">{note}</p>
      {children}
    </section>
  );
}

/** A small caption over a row of examples. */
export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2.5 text-[13px] font-semibold">{title}</h3>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

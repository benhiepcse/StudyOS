import type { ReactNode } from "react";

const RADIUS = 46, LENGTH = 2 * Math.PI * RADIUS;

/** The big clock. `share` is how much of this part is over, or null without an end; what it says is in `children`. */
export function Ring({ share, resting, children }: { share: number | null; resting?: boolean; children: ReactNode }) {
  return (
    <div className="relative mx-auto grid aspect-square w-full max-w-60 place-items-center md:max-w-72">
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="5">
        <circle cx="50" cy="50" r={RADIUS} stroke="var(--chart-track)" />
        {!!share && <circle data-share={share.toFixed(3)} cx="50" cy="50" r={RADIUS} stroke={resting ? "var(--chart-2)" : "var(--chart-1)"} strokeLinecap="round" strokeDasharray={`${share * LENGTH} ${LENGTH}`} />}
      </svg>
      <div className="grid justify-items-center gap-1 text-center">{children}</div>
    </div>
  );
}

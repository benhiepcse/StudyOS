import { cn } from "@/shared/ui/utils";
import { showNumber } from "../form";

/** A final score and its letter, which is a word of its own and not a colour. */
export function Score({ score, band, large }: { score: number; band: string | null; large?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className={cn("font-heading font-bold tabular-nums", large ? "text-[2.5rem] leading-[48px] tracking-[-.025em]" : "text-lg leading-6")}>{showNumber(score)}</span>
      <span className={cn("rounded-full bg-(--flat-trough) font-semibold wrap-anywhere", large ? "px-3.5 py-1 text-base" : "px-2.5 py-0.5 text-[0.8125rem]")}>
        {band ?? "Dưới các mức"}
      </span>
    </span>
  );
}

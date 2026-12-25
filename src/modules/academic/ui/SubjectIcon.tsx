import { BookOpen } from "lucide-react";
import { cn } from "@/shared/ui/utils";
import type { SubjectColor } from "../schema";

/** A white book on a tile in the colour of the subject. */
export function SubjectIcon({ color, className }: { color: SubjectColor; className?: string }) {
  return (
    <span aria-hidden className={cn("tile grid size-10 shrink-0 place-items-center rounded-xl text-(--on-module) [&_svg]:size-5", className)} style={{ backgroundColor: `var(--mod-${color})` }}>
      <BookOpen />
    </span>
  );
}

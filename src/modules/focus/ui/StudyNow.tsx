"use client";

import { Play } from "lucide-react";
import { IconButton } from "@/shared/ui/IconButton";
import { useStudyNow } from "../queries";

/** Starts the clock for one thing, from where that thing is shown. `name` tells a screen reader which. */
export function StudyNow({ link, name, className }: { link: string; name: string; className?: string }) {
  const { study, starting } = useStudyNow();
  return <IconButton label={`Học ngay: ${name}`} title="Học ngay" aria-busy={starting || undefined} className={className} onClick={() => void study(link)}><Play aria-hidden /></IconButton>;
}

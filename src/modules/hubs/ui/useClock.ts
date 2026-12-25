"use client";

import { useNow } from "@/shared/time/useNow";
import { usePerson } from "@/shared/ui/shell/Shell";
import { whenText } from "../text";

/** Who is looking and what time it is for them; `when` shows a moment in the time zone of their profile. */
export function useClock() {
  const { id: me, timezone } = usePerson(), now = useNow();
  return { me, now, timezone, when: (instant: string) => whenText(instant, timezone, now) };
}

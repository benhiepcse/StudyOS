"use client";

import { useRef, useState } from "react";
import type { ActivityDTO } from "@/modules/hubs/domain";
import { activityText } from "@/modules/hubs/text";
import { useClock } from "@/modules/hubs/ui/useClock";
import { Button } from "@/shared/ui/Button";
import { keepFocus } from "@/shared/ui/keepFocus";
import { ownHistory } from "../links";
import { PartSection } from "./PartSection";

const FIRST = 5;
/** The server sends this many lines at most. */
const FULL = 50;

/** Who changed what in this task, the newest first. */
export function TaskHistory({ history }: { history: ActivityDTO[] }) {
  const box = useRef<HTMLElement>(null), [all, setAll] = useState(false), { me, timezone, when } = useClock();
  const lines = ownHistory(history), more = all ? 0 : lines.length - FIRST;
  return (
    <PartSection box={box} title="Lịch sử">
      <ol className="grid gap-2.5 text-sm">
        {lines.slice(0, all ? undefined : FIRST).map((line) => {
          const { text, changes } = activityText(line, me, timezone);
          return (
            <li key={line.id}>
              <p className="wrap-anywhere">{text}</p>
              {changes.map(({ label, from, to }) => <p key={label} className="text-[0.8125rem] wrap-anywhere text-(--text-2)">{label}: {from} <span aria-hidden>→</span><span className="sr-only">thành</span> {to}</p>)}
              <p className="text-[0.8125rem] text-(--text-2)"><time dateTime={line.createdAt}>{when(line.createdAt)}</time></p>
            </li>
          );
        })}
      </ol>
      {more > 0 && <Button className="w-fit" onClick={() => { setAll(true); keepFocus(box.current); }}>Xem thêm {more} thay đổi</Button>}
      {all && history.length >= FULL && <p className="text-[0.8125rem] text-(--text-2)">Những thay đổi cũ hơn nằm trong Nhật ký của nhóm.</p>}
    </PartSection>
  );
}

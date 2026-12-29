"use client";

import { CalendarX2, Pencil, RotateCcw, SearchX } from "lucide-react";
import { useState } from "react";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { clashLines, fullDay, hours, sessionDates, sessionOf, type Session } from "../eventForm";
import { restoreSession, useCalendarWrites, useSeries } from "../eventQueries";
import type { FormSheetProps } from "./FormSheet";
import { LoadNote } from "./LoadNote";
import { SeriesEditor, type SeriesEditorProps } from "./SeriesEditor";
import { ZoneNote } from "./SeriesForm";

/** Every session of one weekly series, to edit, cancel or restore one of them. */
export function SessionsSheet({ open, onOpenChange, seriesId }: FormSheetProps & { seriesId: string }) {
  const query = useSeries(seriesId, open), series = query.data, gone = isCode(query.error, "NOT_FOUND");
  const { timezone } = usePerson(), now = useNow();
  const { changed } = useCalendarWrites(), saveKey = useSaveKey();
  const [past, setPast] = useState(false);
  const [editing, setEditing] = useState<Pick<SeriesEditorProps, "open" | "action" | "date"> | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [failure, setFailure] = useState("");

  async function restore(date: string) {
    if (restoring) return;
    setRestoring(date);
    setFailure("");
    try {
      const { warnings } = await restoreSession(series!, date, saveKey.keyFor([series!.id, series!.version, date]));
      saveKey.saved();
      toast({ title: `Đã khôi phục buổi ${fullDay(date)}`, description: warnings.length ? `Trùng giờ: ${clashLines(warnings, timezone).map(({ what, when }) => `${what}, ${when}`).join("; ")}.` : undefined, tone: "success" });
    } catch (error) {
      setFailure(isCode(error, "VERSION_CONFLICT") ? "Lịch này vừa được sửa ở nơi khác. Đã tải bản mới nhất, hãy thử lại." : messageOf(error));
    }
    changed();
    setRestoring(null);
  }

  const sessions = series && !gone ? sessionDates(series).map((date) => sessionOf(series, date)) : [];
  const today = series && localParts(now, series.timezone).date;
  const isPast = ({ start }: Session) => start.date < today!;
  const before = sessions.filter(isPast).length, shown = past ? sessions : sessions.filter((session) => !isPast(session));
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title="Các buổi" description={series ? `${series.title}, ${sessions.length} buổi` : undefined}>
        {gone ? <EmptyState icon={<SearchX />} title="Lịch này không còn nữa" description="Lịch đã bị xóa." />
          : !series ? <LoadNote what="các buổi" query={query} />
          : (
            <div>
              <ZoneNote timezone={series.timezone} />
              <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
              {before > 0 && <Button className="mb-2" aria-expanded={past} onClick={() => setPast(!past)}>{past ? "Ẩn" : "Hiện"} {before} buổi đã qua</Button>}
              {shown.length === 0 && <p className="py-2 text-sm text-(--text-2)">Không còn buổi nào sắp tới.</p>}
              <ul>
                {shown.map((session) => (
                  <Row key={session.originalDate} session={session} restoring={restoring === session.originalDate} onRestore={() => void restore(session.originalDate)}
                    onAct={(action) => setEditing({ open: true, action, date: session.originalDate })} />
                ))}
              </ul>
            </div>
          )}
      </Sheet>
      {editing && <SeriesEditor seriesId={seriesId} {...editing} onOpenChange={(next) => setEditing({ ...editing, open: next })} />}
    </>
  );
}

function Row({ session, restoring, onRestore, onAct }: { session: Session; restoring: boolean; onRestore: () => void; onAct: (action: "edit" | "delete") => void }) {
  const { state, originalDate, start, location } = session, name = fullDay(originalDate), cancelled = state === "cancelled";
  return (
    <li data-session={originalDate} className="flex min-h-11 items-center gap-2 border-b border-(--separator) py-2 last:border-0">
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", cancelled && "text-(--text-2) line-through")}>{fullDay(start.date)}, {hours(session)}</p>
        <p className="text-[0.8125rem] wrap-anywhere text-(--text-2) empty:hidden">{[location, state === "moved" && start.date !== originalDate && `dời từ ${name}`].filter(Boolean).join(" · ")}</p>
        {state !== "normal" && <div className="mt-1"><Badge tone={cancelled ? "overdue" : "warning"}>{cancelled ? "Đã hủy" : "Đã dời"}</Badge></div>}
      </div>
      {cancelled ? <Button loading={restoring} aria-label={`Khôi phục buổi ${name}`} onClick={onRestore}><RotateCcw aria-hidden />Khôi phục</Button> : (
        <>
          <IconButton label={`Sửa buổi ${name}`} onClick={() => onAct("edit")}><Pencil aria-hidden /></IconButton>
          <IconButton label={`Hủy hoặc xóa buổi ${name}`} onClick={() => onAct("delete")}><CalendarX2 aria-hidden /></IconButton>
        </>
      )}
    </li>
  );
}

"use client";

import { CalendarX2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { toast } from "@/shared/ui/Toast";
import { fullDay, hours, sessionOf } from "../eventForm";
import { restoreSession, useCalendarWrites, useSeries, type Opts } from "../eventQueries";
import type { FormSheetProps } from "./FormSheet";
import { LoadNote } from "./LoadNote";
import { OneSessionForm, RuleForm, type Scope } from "./SeriesForm";
import { SeriesScopeDialog } from "./SeriesScopeDialog";

export interface SeriesEditorProps extends FormSheetProps {
  action: "edit" | "delete";
  seriesId: string;
  /** The original date of the session, which stays the same when it is moved. */
  date: string;
  /** Offers the way to the list of all sessions, where one is cancelled or restored. */
  onSessions?: () => void;
}

/** Edits or deletes a session of a weekly series: asks which ones are meant, then shows the form for them, or deletes them.
    Keep it mounted and use `open`: what was typed is still there after closing it by accident. */
export const SeriesEditor = (props: SeriesEditorProps) => <Editor key={`${props.seriesId} ${props.date}`} {...props} />;

function Editor({ open, onOpenChange, action, seriesId, date, onSessions }: SeriesEditorProps) {
  const query = useSeries(seriesId, open), series = query.data;
  const { changed, newestSeries } = useCalendarWrites();
  const [scope, setScope] = useState<Scope | null>(null); // of the form, which stays when it is closed
  const [asking, setAsking] = useState(true);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setAsking(true);
  }
  const session = series && sessionOf(series, date), day = fullDay(date);

  /** From the message after cancelling. The list of sessions has the same button, for later. */
  async function undo() {
    try {
      await restoreSession(await newestSeries(seriesId), date, crypto.randomUUID());
      toast({ title: `Đã khôi phục buổi ${day}`, tone: "success" });
    } catch (error) {
      toast({ title: "Chưa khôi phục được", description: messageOf(error), tone: "error" });
    }
    changed();
  }
  async function run(chosen: Scope, opts: Opts) {
    if (action === "edit") {
      setScope(chosen);
      setAsking(false);
      return;
    }
    await api("DELETE", `/event-series/${seriesId}`, chosen === "all" ? { scope: chosen } : { scope: chosen, occurrenceDate: date }, opts);
    onOpenChange(false);
    changed();
    toast(chosen === "one" ? { title: `Đã hủy buổi ${day}`, action: { label: "Hoàn tác", onClick: () => void undo() } }
      : { title: chosen === "all" ? `Đã xóa lịch “${series!.title}”` : `Đã xóa từ buổi ${day} trở đi` });
  }
  const form = { open: open && !asking, onOpenChange };
  return (
    <>
      <SeriesScopeDialog open={open && asking} onOpenChange={onOpenChange} title={action === "edit" ? "Sửa buổi nào?" : "Xóa buổi nào?"} confirm={action === "edit" ? "Tiếp tục" : "Xóa"}
        danger={action === "delete"} session={session ? `${series.title}, ${fullDay(session.start.date)}, ${hours(session)}` : ""} version={series?.version ?? 0} run={run} reload={() => newestSeries(seriesId)}
        extra={onSessions && <div><Button onClick={onSessions}><CalendarX2 aria-hidden />Hủy, xóa hoặc khôi phục buổi</Button></div>}
        loading={series ? undefined : <LoadNote what="lịch học" query={query} />} />
      {series && scope === "one" && <OneSessionForm {...form} series={series} date={date} />}
      {series && scope && scope !== "one" && <RuleForm key={scope} {...form} series={series} from={scope === "following" ? date : undefined} />}
    </>
  );
}

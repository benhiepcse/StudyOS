"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { ChevronDown, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { showMinutes, weekDates } from "@/modules/calendar/plan";
import { reasonOf } from "@/modules/academic/topic-queries";
import { daysBetween, localParts, showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { cn } from "@/shared/ui/utils";
import type { PreviewDTO, StudyOption } from "../domain";
import { calendarWeeks, type Draft, KINDS, optionText, rangeText, shortDate, type Shown, shownSessions } from "../view";

const TITLE = "text-lg leading-7 font-bold";
const VIEWS = [{ value: "weeks" as const, label: "Từng tuần" }, { value: "calendar" as const, label: "Lịch" }, { value: "lessons" as const, label: "Từng bài" }];

/** The third step: the plan as it would be. What does not fit is said in minutes, for each week, with what can be done about it. */
export function Preview({ draft, set, query, onOption }: { draft: Draft; set: (changes: Partial<Draft>) => void; query: UseQueryResult<PreviewDTO>; onOption: (option: StudyOption) => void }) {
  const { data, error, isFetching } = query, [view, setView] = useState<(typeof VIEWS)[number]["value"]>("weeks");
  if (error) return <Card><EmptyState icon={<CircleAlert />} title="Chưa xếp được kế hoạch" description={reasonOf(error)} action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} /></Card>;
  if (!data) return <Card role="status" aria-busy="true" aria-label="Đang xếp thử" className="grid gap-3"><Skeleton className="h-6 w-2/5" /><Skeleton className="w-3/5" /><Skeleton className="h-24 rounded-2xl" /></Card>;
  const sessions = shownSessions(data), { result } = data, last = sessions.at(-1), minutes = sessions.reduce((sum, one) => sum + one.minutes, 0);
  return (
    <div aria-busy={isFetching} className={cn("grid gap-4 transition-opacity lg:gap-6", isFetching && "opacity-60")}>
      <Card aria-labelledby="preview-sum" className="grid gap-4">
        <div role="status">
          <h2 id="preview-sum" className={TITLE}>{sessions.length ? `${sessions.length} phiên, ${showMinutes(minutes)}` : "Chưa xếp được phiên nào"}</h2>
          {last && <p className="text-sm text-(--text-2)">{showDate(sessions[0]!.date)} đến {showDate(last.date)}, học {result.studyDays} ngày. Chưa có gì được lưu.</p>}
        </div>
        {result.missingMin > 0 && <Missing data={data} draft={draft} onOption={onOption} />}
        {result.cappedByProfile && <Note><b className="font-semibold">Giới hạn mỗi ngày trong Cài đặt thấp hơn số giờ bạn chọn</b>, nên app xếp theo giới hạn đó. <ButtonLink href="/settings#gio-hoc" target="_blank" className="mt-2">Mở Cài đặt</ButtonLink></Note>}
        {data.outside.length > 0 && (
          <Note><b className="font-semibold">Có bài cần học trước mà chưa chọn:</b> {data.outside.slice(0, 4).map(({ lesson, needs }) => `“${lesson}” cần “${needs}”`).join("; ")}{data.outside.length > 4 && ` và ${data.outside.length - 4} chỗ khác`}. Vẫn lưu được.</Note>
        )}
      </Card>
      {sessions.length > 0 && (
        <Card aria-label="Lịch dự kiến" className="grid gap-4">
          <Segmented className="max-w-[420px]" label="Cách xem" options={VIEWS} value={view} onValueChange={setView} />
          {view === "weeks" ? <Weeks key={sessions.length} data={data} sessions={sessions} /> : view === "calendar" ? <Month sessions={sessions} /> : <Lessons data={data} draft={draft} set={set} />}
        </Card>
      )}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <div className="flex gap-2.5 rounded-2xl bg-(--flat-chip) p-3 text-sm"><Info aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-accent-ink)" /><div className="min-w-0 wrap-anywhere">{children}</div></div>
);

/** When every lesson would be learned if the person goes on like this. The first thing to know when the time is too short. */
function Expected({ data: { forecast, examAt, timezone, options }, draft, onOption }: { data: PreviewDTO; draft: Draft; onOption: (option: StudyOption) => void }) {
  if (!forecast) return null;
  const { date, needMin, topics, endDate } = forecast, exam = examAt && localParts(Date.parse(examAt), timezone).date;
  const { reviewDays, finalReview, groupReview } = draft.settings, reviews = reviewDays.length > 0 || finalReview || groupReview;
  const late = date ? daysBetween(draft.endDate, date) : 0, pastExam = exam && date && date > exam;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pl-[30px]">
      <div className="min-w-0 flex-1 basis-60 text-sm">
        <p className="font-semibold">Dự kiến học xong hết {topics.length} bài</p>
        <p className="text-xl leading-8 font-bold tabular-nums">{date ? `${WEEKDAY_NAMES[weekdayOf(date)]}, ${showDate(date)}` : "Hơn một năm nữa"}</p>
        <p className="text-(--text-2)">
          {!date ? "Hãy thêm giờ học hoặc bớt bài."
            : late > 0 ? `Muộn hơn ngày kết thúc ${late} ngày${pastExam ? `, sau ngày thi ${daysBetween(exam, date)} ngày` : ""}.`
            : "Kịp trước ngày kết thúc. Phần thiếu là giờ học thêm cho các chương."}
          {" "}Các bài cần {showMinutes(needMin)}, tính theo số giờ mỗi ngày{draft.settings.paceDays ? " và nhịp chương" : ""} đang chọn{reviews ? ", chưa kể các buổi ôn cuối" : ""}.
        </p>
      </div>
      {endDate && !options.some(({ kind }) => kind === "more_days") && <Button onClick={() => onOption({ kind: "more_days", endDate, addDays: daysBetween(draft.endDate, endDate) })}>Kết thúc {showDate(endDate)}</Button>}
    </div>
  );
}

function Missing({ data, draft, onOption }: { data: PreviewDTO; draft: Draft; onOption: (option: StudyOption) => void }) {
  const { result, options, lessons } = data;
  const weeks = result.weeks.filter(({ missingMin }) => missingMin > 0);
  return (
    <section aria-labelledby="missing" className="grid gap-3 rounded-2xl bg-(--flat-chip) p-4">
      <div className="flex gap-2.5 text-sm">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-(--glass-warning-ink)" />
        <div className="grid min-w-0 gap-1">
          <h3 id="missing" className="text-[0.9375rem] font-bold">Còn thiếu {showMinutes(result.missingMin)}</h3>
          <p>App không tự xếp quá số giờ bạn chọn. {weeks.length > 0 && <>Thiếu ở: {weeks.slice(0, 6).map(({ from, to, missingMin }) => `tuần ${rangeText(from, to)} thiếu ${showMinutes(missingMin)}`).join("; ")}{weeks.length > 6 && ` và ${weeks.length - 6} tuần khác`}.</>}</p>
        </div>
      </div>
      <Expected data={data} draft={draft} onOption={onOption} />
      {options.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {options.map((option) => {
            const { title, detail } = optionText(option, lessons);
            return (
              <li key={option.kind}>
                <button type="button" onClick={() => onOption(option)} className="flat-button flex h-full min-h-11 w-full flex-col rounded-2xl bg-(--flat-chip) px-4 py-3 text-left text-sm">
                  <b className="font-semibold">{title}</b><span className="wrap-anywhere text-(--text-2)">{detail}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm">Không có thay đổi nào đủ bù một mình. Hãy quay lại để vừa thêm ngày, vừa thêm giờ hoặc bớt bài.</p>}
    </section>
  );
}

/** One session on one line: when, what kind, and which lesson. */
const Line = ({ from, to, kind, name, minutes }: Shown) => (
  <li className="flex items-baseline gap-3 py-1.5 text-sm">
    <span className="w-[92px] shrink-0 tabular-nums">{from}–{to}</span>
    <span className="min-w-0 flex-1 wrap-anywhere"><span className="font-semibold">{KINDS[kind].word}</span>{kind !== "final" && <> · {name}</>}</span>
    <span className="shrink-0 text-[0.8125rem] text-(--text-2) tabular-nums">{showMinutes(minutes)}</span>
  </li>
);
const byDay = (sessions: Shown[]) => { const days = new Map<string, Shown[]>(); for (const one of sessions) days.set(one.date, [...days.get(one.date) ?? [], one]); return days; };

function Weeks({ data, sessions }: { data: PreviewDTO; sessions: Shown[] }) {
  return (
    <ul>
      {data.result.weeks.map((week, i) => {
        const mine = sessions.filter(({ date }) => date >= week.from && date <= week.to);
        return <Week key={week.from} first={i < 2} title={`Tuần ${i + 1}`} range={rangeText(week.from, week.to)} missing={week.missingMin} sessions={mine} />;
      })}
    </ul>
  );
}

function Week({ first, title, range, missing, sessions }: { first: boolean; title: string; range: string; missing: number; sessions: Shown[] }) {
  const [open, setOpen] = useState(first), id = useId(), total = sessions.reduce((sum, one) => sum + one.minutes, 0);
  return (
    <li className="border-b border-(--separator) last:border-0">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} disabled={!sessions.length} onClick={() => setOpen(!open)}
          className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl py-2 text-left text-sm -outline-offset-2">
          <span className="font-semibold">{title}</span><span className="text-(--text-2) tabular-nums">{range}</span>
          <span className="ml-auto flex items-center gap-2">
            {missing > 0 && <Badge tone="warning">Thiếu {showMinutes(missing)}</Badge>}
            <span className="tabular-nums">{total ? showMinutes(total) : "Không học"}</span>
            <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180", !sessions.length && "opacity-0")} />
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && [...byDay(sessions)].map(([date, list]) => (
          <div key={date} className="grid pb-2 sm:grid-cols-[150px_1fr]">
            <h4 className="py-1.5 text-sm font-semibold">{WEEKDAY_NAMES[weekdayOf(date)]}, {shortDate(date)}</h4>
            <ul>{list.map((one) => <Line key={one.id} {...one} />)}</ul>
          </div>
        ))}
      </div>
    </li>
  );
}

/** On a phone a day has room for its number only. The month is in what the button is called, and above the sessions. */
const DayNumber = ({ date }: { date: string }) => <><span className="lg:hidden">{Number(date.slice(8))}</span><span className="max-lg:hidden">{shortDate(date)}</span></>;

/** The whole plan as a calendar. A day opens below it. */
function Month({ sessions }: { sessions: Shown[] }) {
  const { weekStart } = usePerson(), days = byDay(sessions), first = sessions[0]!.date, last = sessions.at(-1)!.date, [picked, setPicked] = useState(first);
  const shown = days.get(picked) ? picked : first;
  return (
    <div className="grid gap-4">
      <table className="w-full table-fixed border-separate border-spacing-1">
        <caption className="sr-only">Số giờ học mỗi ngày. Bấm một ngày để xem các phiên.</caption>
        <thead><tr>{weekDates(first, weekStart).map((date) => <th key={date} scope="col" className="pb-1 text-xs font-medium text-(--text-2)">{WEEKDAYS[weekdayOf(date)]}</th>)}</tr></thead>
        <tbody>
          {calendarWeeks(first, last, weekStart).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const list = days.get(date), total = list?.reduce((sum, one) => sum + one.minutes, 0) ?? 0;
                return (
                  <td key={date} className="p-0 align-top">
                    {list ? (
                      <button type="button" aria-pressed={date === shown} onClick={() => setPicked(date)}
                        className={cn("flat-button flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-xl bg-(--flat-chip) p-1 lg:min-h-20 lg:items-stretch lg:justify-start lg:p-3 lg:text-left", date === shown && "outline-2 -outline-offset-2 outline-(--primary)")}>
                        <span className="sr-only">{WEEKDAY_NAMES[weekdayOf(date)]}, {showDate(date)}: {list.length} phiên, {showMinutes(total)}</span>
                        <span aria-hidden className="contents">
                        <span className="text-xs font-semibold tabular-nums"><DayNumber date={date} /></span>
                        <span className="text-[0.6875rem] tabular-nums lg:hidden">{total}′</span>
                        {list.slice(0, 2).map((one) => (
                          <span key={one.id} className="flex items-center gap-1 text-xs max-lg:hidden"><span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: KINDS[one.kind].color }} /><span className="truncate">{one.kind === "learn" ? one.name : KINDS[one.kind].word}</span></span>
                        ))}
                        {list.length > 2 && <span className="text-xs text-(--text-2) max-lg:hidden">và {list.length - 2} phiên</span>}
                        </span>
                      </button>
                    ) : <span className="grid min-h-14 place-items-center text-xs text-(--text-2) tabular-nums lg:min-h-20 lg:place-items-start lg:p-3"><DayNumber date={date} /></span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <section aria-live="polite" aria-label="Các phiên của ngày đang chọn">
        <h3 className="text-sm font-semibold">{WEEKDAY_NAMES[weekdayOf(shown)]}, {showDate(shown)}</h3>
        <ul>{days.get(shown)!.map((one) => <Line key={one.id} {...one} />)}</ul>
      </section>
    </div>
  );
}

/** How long each lesson gets, which the person can set for any of them. */
function Lessons({ data, draft, set }: { data: PreviewDTO; draft: Draft; set: (changes: Partial<Draft>) => void }) {
  const [asked, setAsked] = useState<{ id: string; name: string } | null>(null), [text, setText] = useState(""), [problem, setProblem] = useState(""), form = useId();
  const later = new Map(data.forecast?.topics.map((one) => [one.id, one.date]));
  const given = new Map(data.result.topics.map((one) => [one.id, one]));
  const change = (min: number | null) => { set({ minutes: { ...draft.minutes, [asked!.id]: min } }); setAsked(null); };
  function save() {
    const min = Math.round(Number(text) / 5) * 5;
    if (!/^\d{1,5}$/.test(text.trim()) || min < 5 || min > 60_000) return setProblem("Nhập số phút, từ 5 trở lên.");
    change(min);
  }
  return (
    <>
      <p className="text-sm text-(--text-2)">App chia thời gian theo độ khó và mức quan trọng của bài. Bấm một bài để tự đặt số phút.</p>
      <ul>
        {data.lessons.map(({ id, name, minutes }) => {
          const one = given.get(id), total = (one?.learnMin ?? 0) + (one?.practiceMin ?? 0), done = total ? one?.learnedOn ?? later.get(id) : null;
          return (
            <li key={id} className="border-b border-(--separator) last:border-0">
              <button type="button" onClick={() => { setAsked({ id, name }); setText(String(minutes ?? (total || 60))); setProblem(""); }}
                className="-mx-2 flex min-h-11 w-[calc(100%+16px)] flex-wrap items-center gap-x-3 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-(--flat-chip)">
                <span className="min-w-0 flex-1 basis-48 font-medium wrap-anywhere">{name}</span>
                {!!one?.missingMin && <Badge tone="warning">Thiếu {showMinutes(one.missingMin)}</Badge>}
                <span className="text-(--text-2) tabular-nums">{minutes === null ? "" : "Tự đặt: "}{showMinutes(total)}{one?.practiceMin ? `, có ${showMinutes(one.practiceMin)} luyện tập` : ""}</span>
                {done && <span className="tabular-nums">Dự kiến xong {showDate(done)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog open={asked !== null} onOpenChange={() => setAsked(null)} title="Thời lượng của bài" description={asked?.name}
        footer={<><Button onClick={() => change(null)}>Để app tự chia</Button><Button variant="primary" type="submit" form={form}>Dùng số này</Button></>}>
        <form id={form} noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Field data-first-focus label="Số phút học và luyện tập" inputMode="numeric" autoComplete="off" value={text} error={problem || undefined} onChange={(e) => { setText(e.target.value); setProblem(""); }} />
        </form>
      </Dialog>
    </>
  );
}

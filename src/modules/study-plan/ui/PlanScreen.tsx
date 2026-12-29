"use client";

import { CalendarSync, ChevronDown, ChevronLeft, CircleAlert, Clock, Ellipsis, Lock, Pencil, SearchX, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { reasonOf } from "@/modules/academic/topic-queries";
import { showMinutes } from "@/modules/calendar/plan";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { isCode, messageOf } from "@/shared/http/problems";
import { dayLabel, localParts, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Badge } from "@/shared/ui/Badge";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Checkbox } from "@/shared/ui/Checkbox";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem } from "@/shared/ui/Menu";
import { Progress } from "@/shared/ui/Progress";
import { Segmented } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import { cn } from "@/shared/ui/utils";
import { type ItemDTO, KIND_PREFIX, type SessionDTO, type StudyPlanDTO } from "../domain";
import { usePlanDetail, useStudyWrites } from "../queries";
import { attentionText, type Chapter, chaptersOf, RATINGS, stateText, whenText } from "../view";
import { Answer } from "./Answer";
import { EditPlan } from "./EditPlan";

const TITLE = "text-lg leading-7 font-bold";
const Back = () => <ButtonLink href="/study-plans"><ChevronLeft aria-hidden />Tất cả kế hoạch</ButtonLink>;

/** /study-plans/:id: how far each chapter is, what comes next, and what has to be put right. */
export function PlanScreen({ id }: { id: string }) {
  const query = usePlanDetail(id);
  if (query.data) return <Loaded plan={query.data} reload={() => query.refetch()} />;
  return (
    <>
      <PageHeader title="Kế hoạch học" actions={<Back />} />
      <Card>
        {!query.error ? <div role="status" aria-busy="true" aria-label="Đang tải kế hoạch" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>
          : isCode(query.error, "NOT_FOUND") ? <EmptyState icon={<SearchX />} title="Không tìm thấy kế hoạch này" description="Kế hoạch có thể đã được dừng ở nơi khác." />
          : <EmptyState icon={<CircleAlert />} title="Chưa tải được kế hoạch" description={messageOf(query.error)} action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />}
      </Card>
    </>
  );
}

function Loaded({ plan, reload }: { plan: StudyPlanDTO; reload: () => Promise<{ data?: StudyPlanDTO }> }) {
  const { timezone } = usePerson(), today = localParts(useNow(), timezone).date, router = useRouter(), writes = useStudyWrites(), rearrange = usePlanner();
  const [editing, setEditing] = useState(false), [stopping, setStopping] = useState(false);
  const { chapters, reviews } = chaptersOf(plan.items), lessons = plan.items.filter(({ kind }) => kind === "lesson"), alive = plan.state === "active";
  const done = plan.items.reduce((sum, one) => sum + one.doneMin, 0), planned = plan.items.reduce((sum, one) => sum + one.learnMin + one.practiceMin, 0);
  const next = plan.sessions.find(({ state }) => state === "upcoming" || state === "now"), text = alive ? attentionText(plan) : null, titles = new Map(plan.items.map((one) => [one.taskId, one.title]));
  const again = () => rearrange({ trigger: "rebalance_study", studyPlanId: plan.id });
  const facts = [
    ["Bài đã học", `${lessons.filter(({ learned }) => learned).length} trên ${lessons.length}`],
    ["Phiên tới", next ? whenText(next, timezone, today) : "Không còn"],
    plan.examAt ? ["Ngày thi", dayLabel(localParts(plan.examAt, timezone).date, today)] : ["Kết thúc", showDate(plan.endDate)],
  ];
  return (
    <>
      <PageHeader title={plan.title} note={plan.subjectName} actions={<>
        <Back />
        {alive && <Button onClick={() => setEditing(true)}><Pencil aria-hidden />Sửa</Button>}
        {alive && <Menu align="end" trigger={<IconButton label="Tùy chọn khác"><Ellipsis aria-hidden /></IconButton>}>
          {!plan.ended && <MenuItem icon={<CalendarSync aria-hidden />} onSelect={again}>Xếp lại phần còn lại</MenuItem>}
          <MenuItem icon={<Square aria-hidden />} danger onSelect={() => setStopping(true)}>Dừng kế hoạch</MenuItem>
        </Menu>}
      </>} />
      <div className="grid gap-4 lg:gap-6">
        <Card aria-label="Tiến độ" data-guide-id="plan-progress" className="grid gap-4">
          <Progress label="Đã học" value={done} max={Math.max(planned, 1)} valueText={`${showMinutes(done)} trên ${showMinutes(planned)}`} color={`var(--mod-${plan.color})`} />
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
            {facts.map(([name, value]) => <div key={name} className="flex items-baseline justify-between gap-3 sm:block"><dt className="text-[0.8125rem] text-(--text-2)">{name}</dt><dd className="text-sm font-semibold tabular-nums">{value}</dd></div>)}
          </dl>
          {!alive && <p className="text-sm">Kế hoạch này đã dừng.</p>}
          {text && (
            <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm", plan.attention.suggest && "rounded-2xl bg-(--flat-chip) p-3")}>
              {plan.attention.suggest && <CalendarSync aria-hidden className="size-5 shrink-0 text-(--glass-warning-ink)" />}
              <p className="min-w-0 flex-1 basis-52">{text}{plan.ended && " Kế hoạch đã qua ngày kết thúc: đổi ngày kết thúc để xếp tiếp."}</p>
              {plan.ended ? <Button onClick={() => setEditing(true)}>Đổi ngày kết thúc</Button> : <Button onClick={again}>Xếp lại</Button>}
            </div>
          )}
        </Card>
        <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] lg:gap-6">
          <Card aria-labelledby="plan-chapters">
            <h2 id="plan-chapters" className={cn(TITLE, "mb-1")}>Theo chương</h2>
            <ul>{chapters.map((chapter, i) => <ChapterRow key={chapter.id} first={i === chapters.findIndex(({ learned, items }) => learned < items.length)} {...{ chapter, plan, timezone, today }} />)}</ul>
            {reviews.length > 0 && (
              <>
                <h3 className="mt-3 text-[0.9375rem] font-bold">Ôn chung</h3>
                <ul>{reviews.map((one) => <li key={one.taskId} className="flex flex-wrap items-center justify-between gap-x-3 border-b border-(--separator) py-2.5 text-sm last:border-0"><Link href={`/tasks/${one.taskId}`} className="min-w-0 font-medium wrap-anywhere hover:underline">{one.title}</Link><span className="text-[0.8125rem] text-(--text-2) tabular-nums">{one.learned ? "Đã ôn" : one.nextReviewAt ? dayLabel(localParts(one.nextReviewAt, timezone).date, today) : "Chưa có lịch"}</span></li>)}</ul>
              </>
            )}
          </Card>
          <Sessions {...{ plan, titles, timezone, today }} />
        </div>
      </div>
      {alive && <EditPlan open={editing} onOpenChange={setEditing} plan={plan} reload={async () => (await reload()).data!} onSaved={plan.ended ? undefined : again} />}
      <ConfirmDelete open={stopping} onOpenChange={setStopping} title="Dừng kế hoạch này?" version={plan.version} description="Các phiên chưa tới sẽ rời khỏi lịch. Bài đã học, câu trả lời và task của các bài vẫn còn."
        run={async (opts) => { await writes.stop(plan.id, opts); toast({ title: `Đã dừng “${plan.title}”` }); router.push("/study-plans"); }} reload={reload} />
    </>
  );
}

function ChapterRow({ chapter, first, plan, timezone, today }: { chapter: Chapter; first: boolean; plan: StudyPlanDTO; timezone: string; today: string }) {
  const [open, setOpen] = useState(first), id = useId(), percent = chapter.plannedMin ? Math.round((chapter.doneMin / chapter.plannedMin) * 100) : 0;
  return (
    <li className="border-b border-(--separator) last:border-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="grid min-h-14 w-full gap-2 rounded-xl py-3 text-left -outline-offset-2">
        <span className="flex items-center gap-3 text-sm">
          <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{chapter.name}</span>
          <span className="shrink-0 text-(--text-2) tabular-nums">{chapter.learned}/{chapter.items.length} bài · {percent}%</span>
          <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </span>
        <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-(--flat-trough)"><span className="block h-full rounded-full" style={{ width: `${percent}%`, background: `var(--mod-${plan.color})` }} /></span>
      </button>
      <ul id={id} hidden={!open} className="pb-2">{open && chapter.items.map((item) => <Lesson key={item.taskId} {...{ item, plan, timezone, today }} />)}</ul>
    </li>
  );
}

function Lesson({ item, plan, timezone, today }: { item: ItemDTO; plan: StudyPlanDTO; timezone: string; today: string }) {
  const writes = useStudyWrites(), [wanted, setWanted] = useState<boolean | null>(null), mastered = wanted ?? item.mastered;
  async function master(on: boolean) {
    setWanted(on);
    try { await writes.master(plan.id, item.taskId, on); } catch (error) { setWanted(null); toast({ title: "Chưa lưu được", description: reasonOf(error), tone: "error" }); }
  }
  const review = item.nextReviewAt && localParts(item.nextReviewAt, timezone).date;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 pl-3 text-sm">
      <div className="min-w-0 flex-1 basis-48">
        <Link href={`/tasks/${item.taskId}`} className="font-medium wrap-anywhere hover:underline">{item.title}</Link>
        <p className="flex flex-wrap items-center gap-x-3 text-[0.8125rem] text-(--text-2)">
          <span className="flex items-center gap-1 tabular-nums"><Clock aria-hidden className="size-3.5" />{showMinutes(item.doneMin)} / {showMinutes(item.learnMin + item.practiceMin)}</span>
          {review && <span className="tabular-nums">Ôn: {dayLabel(review, today)}</span>}
          {item.behindMin > 0 && <span className="font-medium text-(--glass-warning-ink) tabular-nums">Thiếu {showMinutes(item.behindMin)}</span>}
        </p>
      </div>
      {item.learned ? <Checkbox label={<><span aria-hidden>Đã nắm</span><span className="sr-only">Đã nắm: {item.title}</span></>} checked={mastered} onCheckedChange={(on) => void master(on === true)} /> : <span className="text-[0.8125rem] text-(--text-2)">{item.doneMin ? "Đang học" : "Chưa học"}</span>}
    </li>
  );
}

const WHICH = [{ value: "next" as const, label: "Sắp tới" }, { value: "past" as const, label: "Đã qua" }], STEP = 12;
const TONES = { upcoming: null, now: "progress", waiting: "warning", done: "completed", partial: "warning", missed: "overdue" } as const;

function Sessions({ plan, titles, timezone, today }: { plan: StudyPlanDTO; titles: Map<string, string>; timezone: string; today: string }) {
  const next = plan.sessions.filter(({ state }) => state === "upcoming" || state === "now"), past = plan.sessions.filter(({ state }) => state !== "upcoming" && state !== "now").reverse();
  const [which, setWhich] = useState<"next" | "past">(past.some(({ state }) => state === "waiting") || !next.length ? "past" : "next"), [count, setCount] = useState(STEP), [asked, setAsked] = useState<SessionDTO | null>(null), [open, setOpen] = useState(false);
  const list = which === "next" ? next : past;
  return (
    <Card aria-labelledby="plan-sessions" data-guide-id="plan-sessions">
      <h2 id="plan-sessions" className={TITLE}>Các phiên</h2>
      <Segmented className="mt-3" label="Phiên nào" options={WHICH} value={which} onValueChange={(value) => { setWhich(value); setCount(STEP); }} />
      {list.length ? (
        <ul className="mt-2">
          {list.slice(0, count).map((one) => {
            const tone = TONES[one.state], name = `${KIND_PREFIX[one.kind]}${titles.get(one.taskId) ?? "Bài đã xóa"}`;
            return (
              <li key={one.id} className="flex items-center gap-3 border-b border-(--separator) py-3 text-sm last:border-0">
                <div className="grid min-w-0 flex-1 gap-1.5">
                <p className="font-medium wrap-anywhere">{name}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-(--text-2)">
                  <span className="flex items-center gap-1 tabular-nums">{whenText(one, timezone, today)}{one.locked && <Lock role="img" aria-label="Đã khóa" className="size-3.5" />}</span>
                  {tone && <Badge tone={tone}>{stateText(one)}</Badge>}
                  {one.recallRating && <span>{RATINGS[one.recallRating]}</span>}
                </div>
                {one.recallNote && <p className="text-[0.8125rem] wrap-anywhere whitespace-pre-line text-(--text-2)">{one.recallNote}</p>}
                </div>
                {which === "past" && plan.state === "active" && <Button aria-label={`${one.answered ? "Đổi câu trả lời" : "Trả lời"}: ${name}, ${whenText(one, timezone, today)}`} onClick={() => { setAsked(one); setOpen(true); }}>{one.answered ? "Đổi" : "Trả lời"}</Button>}
              </li>
            );
          })}
        </ul>
      ) : <p className="py-4 text-sm text-(--text-2)">{which === "next" ? "Không còn phiên nào phía trước." : "Chưa có phiên nào đã qua."}</p>}
      {list.length > count && <div className="flex justify-center pt-3"><Button onClick={() => setCount(count + 30)}>Xem thêm</Button></div>}
      <Dialog open={open} onOpenChange={setOpen} title="Phiên học thế nào?" description={asked ? `${KIND_PREFIX[asked.kind]}${titles.get(asked.taskId) ?? ""}. ${whenText(asked, timezone, today)}` : undefined}>
        {asked && <Answer key={asked.id} session={plan.sessions.find(({ id }) => id === asked.id) ?? asked} title={titles.get(asked.taskId) ?? "Bài này"} planId={plan.id} onDone={() => setOpen(false)} />}
      </Dialog>
    </Card>
  );
}

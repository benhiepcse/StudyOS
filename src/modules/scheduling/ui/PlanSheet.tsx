"use client";

import { CalendarCheck2, CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCalendar } from "@/modules/calendar/calendarQueries";
import { MAX_CALENDAR_DAYS } from "@/modules/calendar/schema";
import { isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { addDays, localParts, showDate } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { RadioList } from "@/shared/ui/RadioList";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import type { PlanDTO } from "../dto";
import { usePlan, usePlanWrites, useUndo } from "../queries";
import type { NewPlanInput } from "../schema";
import type { OptionKind } from "../types";
import { canApply, countChanges, momentText, nameOf, OPTION_NAMES, optionText, requestTitle, type Viewer } from "../view";
import { ChangeList } from "./ChangeList";
import { Compare } from "./Compare";
import { NotPlaced, RemainingButtons } from "./NotPlaced";

export const HOURS_PAGE = "/settings#gio-hoc";
const LINK = "font-semibold text-(--glass-accent-ink) underline underline-offset-2";

/** A proposed schedule: what would change, why, and what does not fit. It only becomes the calendar with "Áp dụng". */
export function PlanSheet({ request, open, onOpenChange }: { request: NewPlanInput; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { timezone } = usePerson(), viewer = { timezone, today: localParts(useNow(), timezone).date };
  const writes = usePlanWrites(), undo = useUndo(), saveKey = useSaveKey();
  const [id, setId] = useState<string | null>(null), { data: plan, error: lost } = usePlan(id, open);
  const [making, setMaking] = useState(true), [busy, setBusy] = useState(false), [failure, setFailure] = useState<unknown>(null);
  const [refused, setRefused] = useState<string | null>(null); // the plan that the server has called stale
  const [option, setOption] = useState<OptionKind | null>(null), [off, setOff] = useState<ReadonlySet<string>>(new Set());

  async function make() {
    setMaking(true);
    setFailure(null);
    setOption(null);
    setOff(new Set());
    try {
      setId((await writes.create(request)).id);
    } catch (error) {
      setId(null);
      setFailure(error);
    } finally {
      setMaking(false);
    }
  }
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void make();
  });

  const chosenOption = plan?.options.find(({ kind }) => kind === option);
  const groups = plan ? (plan.options.length ? chosenOption?.groups ?? [] : plan.groups) : [];
  const chosen = new Set(groups.filter(({ id, stale }) => !stale && !off.has(id)).map(({ id }) => id));
  const count = countChanges(groups.filter(({ id }) => chosen.has(id)));
  // While something is on its way the plan can turn into an applied or a rejected one, which is no news to tell here.
  const stale = !!plan && !making && !busy && (plan.stale || refused === plan.id);
  const close = () => onOpenChange(false);

  async function apply() {
    const choice = { ...(option && canApply(option) && { option }), groupIds: [...chosen] };
    setBusy(true);
    setFailure(null);
    try {
      const { changes } = await writes.apply(plan!.id, choice, saveKey.keyFor([plan!.id, choice]));
      saveKey.saved();
      close();
      toast({ title: `Đã áp dụng ${changes} thay đổi`, description: "Hoàn tác được cả ở trang Lịch, trong Lịch sử xếp lịch.", tone: "success", action: { label: "Hoàn tác", onClick: () => void undo(plan!.id) } });
    } catch (error) {
      if (isCode(error, "STALE_PLAN")) setRefused(plan!.id);
      else setFailure(error);
      void writes.refresh(plan!.id);
      setBusy(false);
    }
  }
  /** Nothing has changed on the calendar, so a refusal that does not arrive is no loss: the proposal runs out by itself. */
  function reject() {
    void writes.reject(plan!.id).catch(() => {});
    close();
    toast({ title: "Đã bỏ đề xuất", description: "Lịch của bạn vẫn như cũ." });
  }
  async function setRemaining(itemId: string, minutes: number) {
    setBusy(true);
    setFailure(null);
    try {
      await writes.setRemaining(plan!.items[itemId]!, minutes);
      setBusy(false);
      await make();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  }

  const shown = !making && plan;
  const nothing = shown && !plan.groups.length && !plan.options.length;
  const footer = !shown ? undefined
    : stale ? <><Button onClick={close}>Đóng</Button><Button variant="primary" onClick={() => void make()}>Tạo lại đề xuất</Button></>
    : nothing ? <Button variant="primary" onClick={close}>Xong</Button>
    : option === "accept_shortfall" ? <Button variant="primary" onClick={reject}>Giữ lịch như cũ</Button>
    : <>
        <Button disabled={busy} onClick={reject}>Bỏ đề xuất</Button>
        <Button variant="primary" loading={busy} disabled={!count} onClick={() => void apply()}>{count ? `Áp dụng ${count} thay đổi` : "Áp dụng"}</Button>
      </>;
  const problem = failure ?? (shown ? null : lost);
  return (
    <Sheet wide open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }} title={requestTitle(request)}
      description="Bản xem trước. Lịch chỉ đổi khi bạn bấm Áp dụng." footer={footer}>
      <div className="grid min-w-0 content-start gap-5 text-sm">
        <div role="alert" className="grid gap-3 empty:hidden">
          {stale && <Note icon={TriangleAlert} warning><b className="font-semibold">Đề xuất này không còn dùng được.</b> Lịch hoặc giờ rảnh đã đổi, hoặc đã quá giờ. Chưa có gì được áp dụng.</Note>}
          {shown && problem != null && <Note icon={CircleAlert} warning>{messageOf(problem)}</Note>}
        </div>
        {!shown ? (
          problem != null && !making
            ? <EmptyState icon={<CircleAlert />} title="Chưa tạo được đề xuất" description={messageOf(problem)} action={<Button onClick={() => void make()}>Thử lại</Button>} />
            : <div role="status" aria-busy="true" aria-label="Đang tìm giờ trống" className="grid gap-3 py-2"><Skeleton className="w-3/5" /><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-16 rounded-2xl" /></div>
        ) : (
          <Shown key={plan.id} {...{ plan, viewer, groups, chosen, option, off, close, request }} dead={stale || busy}
            onOption={(kind) => { setOption(kind); setOff(new Set()); }} onOff={setOff} onRemaining={(itemId, minutes) => void setRemaining(itemId, minutes)} />
        )}
      </div>
    </Sheet>
  );
}

function Note({ icon: Icon, warning, children }: { icon: LucideIcon; warning?: boolean; children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-2xl bg-(--flat-chip) p-3">
      <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${warning ? "text-(--glass-warning-ink)" : "text-(--glass-accent-ink)"}`} />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

interface ShownProps {
  plan: PlanDTO; viewer: Viewer; request: NewPlanInput; groups: PlanDTO["groups"]; chosen: Set<string>; option: OptionKind | null; off: ReadonlySet<string>;
  /** Only to read: it is stale, or something is on its way. */
  dead: boolean;
  close: () => void; onOption: (kind: OptionKind) => void; onOff: (off: ReadonlySet<string>) => void; onRemaining: (itemId: string, minutes: number) => void;
}

function Shown({ plan, viewer, request, groups, chosen, option, off, dead, close, onOption, onOff, onRemaining }: ShownProps) {
  const { timezone } = viewer, moved = plan.groups.flatMap(({ changes }) => changes.flatMap(({ before, after }) => [before, after].flatMap((span) => (span ? [Date.parse(span.startAt)] : []))));
  // A study plan can run for months: only the days that change are compared.
  const first = localParts(request.trigger === "rebalance_study" && moved.length ? Math.min(...moved) : plan.window.startAt, timezone).date;
  // An option can put sessions on later days than were asked for.
  const ends = [plan.window.endAt, ...plan.options.flatMap((one) => one.groups).flatMap(({ changes }) => changes.flatMap(({ after }) => after?.endAt ?? []))];
  const end = localParts(request.trigger === "rebalance_study" && moved.length ? Math.max(...moved) : Math.max(...ends.map((end) => Date.parse(end))) - 1, timezone).date, furthest = addDays(first, MAX_CALENDAR_DAYS - 1), last = end < furthest ? end : furthest;
  const { items: calendar, query } = useCalendar(first, last);
  const total = countChanges(groups), nothing = !plan.groups.length && !plan.options.length, left = plan.unscheduled.length;
  const target = request.trigger === "prioritize_task" ? request.taskId ?? request.hubTaskId! : null;
  const view = calendar && { plan, groups, calendar, viewer, ...(last < end && { until: last }) };
  const short = plan.options.find(({ kind }) => kind === "reduce_estimate");
  return (
    <>
      <p role="status" className={nothing ? "sr-only" : "text-[0.9375rem] font-semibold"}>
        {nothing ? `Lịch đã ổn, không cần đổi gì.${left ? ` ${left} việc chưa xếp được.` : ""}`
          : plan.options.length && !groups.length ? `Không đủ giờ cho “${nameOf(plan.items, target!)}”. Chọn một cách bên dưới.`
          : `${total} thay đổi${left ? `, ${left} việc chưa xếp được` : ""}`}
      </p>
      {plan.usesDefaultHours && <Note icon={Info}>Bạn chưa đặt giờ rảnh, nên app đang dùng tạm 08:00–11:30, 13:30–17:00 và 19:00–22:00 mọi ngày. <Link href={HOURS_PAGE} onClick={close} className={LINK}>Đặt giờ rảnh của tôi</Link></Note>}
      {nothing && <EmptyState icon={<CalendarCheck2 />} title="Lịch đã ổn, không cần đổi gì" description={request.trigger === "balance_overdue" ? "Việc chỉ tính là trễ khi đã qua giờ hạn của nó." : undefined} />}
      {plan.options.length > 0 && (
        <section aria-labelledby="plan-options" className="grid gap-1">
          <h3 id="plan-options" className="text-[0.9375rem] font-bold">Các cách xử lý</h3>
          <RadioList<OptionKind | ""> label="Các cách xử lý" value={option ?? ""} onValueChange={(kind) => { if (kind && !dead) onOption(kind); }}
            options={plan.options.map((one) => ({ value: one.kind, label: OPTION_NAMES[one.kind], hint: optionText(one, plan.items, viewer) }))} />
          {option === "reduce_estimate" && plan.items[target!] && (
            <RemainingButtons item={plan.items[target!]!} disabled={dead} fits={short!.placedMin} onPick={(minutes) => onRemaining(target!, minutes)} />
          )}
        </section>
      )}
      {groups.length > 0 && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ChangeList {...{ groups, chosen, off, dead, onOff }} view={view ?? { plan, groups, calendar: [], viewer }} />
          {view ? <Compare view={view} chosen={chosen} />
            : query.error ? <Note icon={CircleAlert} warning>Chưa tải được lịch để so sánh. {messageOf(query.error)} <button type="button" className={LINK} onClick={() => void query.refetch()}>Thử lại</button></Note>
            : <div role="status" aria-busy="true" aria-label="Đang tải lịch" className="grid gap-3"><Skeleton className="w-2/5" /><Skeleton className="h-24 rounded-2xl" /></div>}
        </div>
      )}
      {last < end && <Note icon={Info}>Phần so sánh chỉ tới {showDate(last)}. Các thay đổi sau ngày đó có trong danh sách.</Note>}
      {left > 0 && <NotPlaced plan={plan} dead={dead} close={close} onRemaining={onRemaining} />}
      {plan.conflicts.length > 0 && (
        <Note icon={TriangleAlert} warning>
          <p className="font-semibold">Vẫn còn trùng giờ, vì các phiên này đang khóa hoặc đang diễn ra:</p>
          <ul className="mt-1 grid gap-1">
            {plan.conflicts.map(({ blockId, itemId, startAt }) => (
              <li key={`${blockId}${startAt}`}>“{nameOf(plan.items, itemId)}” lúc {momentText(startAt, viewer)}. <Link href={`/calendar?view=day&day=${localParts(startAt, timezone).date}`} onClick={close} className={LINK}>Mở ngày này</Link></li>
            ))}
          </ul>
        </Note>
      )}
      {plan.limited.droppedItems > 0 && <Note icon={Info}>Có quá nhiều việc, nên app chỉ xét những việc gấp nhất. {plan.limited.droppedItems} việc chưa được xét.</Note>}
      {plan.limited.windowEndsAt && <Note icon={Info}>App chỉ xếp tới {momentText(plan.limited.windowEndsAt, viewer)}.</Note>}
      {plan.limited.moreToBalance && <Note icon={Info}>Còn cân bằng thêm được. Áp dụng xong thì bấm Cân bằng tuần lần nữa.</Note>}
    </>
  );
}

"use client";

import { CalendarX2, Lock, TriangleAlert, Unplug } from "lucide-react";
import type { ComponentPropsWithRef } from "react";
import { localParts, WEEKDAYS, addDays, weekdayOf } from "@/shared/time/local";
import { cn } from "@/shared/ui/utils";
import type { BlockDTO } from "../domain";
import type { Piece } from "../plan";

const STATES = [
  { key: "displaced", Icon: Unplug, ink: "text-(--glass-danger-ink)", text: "Phiên này chưa có chỗ, chọn giờ khác", more: "Giờ cũ đã có phiên khác. Lưu lại đúng giờ cũ cũng được, nếu giờ đó đã trống. Phiên chưa tính vào tổng thời gian.", on: (b: BlockDTO) => b.displaced },
  { key: "late", Icon: CalendarX2, ink: "text-(--glass-danger-ink)", text: "Sau hạn của task", more: "Phiên kết thúc sau hạn. Dời phiên sớm hơn, hoặc đổi hạn của task.", on: (b: BlockDTO) => b.conflict === "DEADLINE_MOVED" },
  { key: "overlap", Icon: TriangleAlert, ink: "text-(--glass-warning-ink)", text: "Trùng lịch", more: "Có sự kiện hoặc buổi học vào giờ này.", on: (b: BlockDTO) => b.conflict === "OVERLAP" },
  { key: "early", Icon: TriangleAlert, ink: "text-(--glass-warning-ink)", text: "Ôn trước khi học", more: "Bài này còn phiên học ở phía sau. Dời phiên ôn muộn hơn.", on: (b: BlockDTO) => b.conflict === "BEFORE_LEARNING" },
  { key: "locked", Icon: Lock, ink: "text-(--text-2)", text: "Đã khóa", more: "", on: (b: BlockDTO) => b.locked },
];

/** What there is to know about a session, each as an icon and words. `explain` adds what to do, and leaves out the lock,
    which the form shows as a switch. */
export function BlockStates({ block, explain }: { block: BlockDTO; explain?: boolean }) {
  return STATES.filter(({ key, on }) => on(block) && !(explain && key === "locked")).map(({ key, Icon, ink, text, more }) => (
    <span key={key} className="flex items-start gap-1 text-xs leading-4 font-medium">
      <Icon aria-hidden className={cn("mt-px size-3.5 shrink-0", ink)} />
      <span className="min-w-0">{text}{explain && more && <span className="mt-0.5 block text-[0.8125rem] leading-[18px] font-normal text-(--text-2)">{more}</span>}</span>
    </span>
  ));
}

export interface BlockItemProps extends ComponentPropsWithRef<"div"> {
  piece: Piece;
  /** The day that it is shown on. */
  date: string;
  timezone: string;
  onOpen: () => void;
}

/** One session on one day: press it to edit it. Flat, on the glass of the plan. A div, because Firefox cannot drag a button. */
export function BlockItem({ piece: { block, before, after }, date, timezone, onOpen, className, ...rest }: BlockItemProps) {
  const from = localParts(block.startAt, timezone), to = localParts(block.endAt, timezone);
  const other = before ? `Từ ${WEEKDAYS[weekdayOf(from.date)]}` : after ? `Sang ${WEEKDAYS[weekdayOf(addDays(date, 1))]}` : null;
  return (
    <div {...rest} role="button" tabIndex={0} data-block={block.id} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      className={cn("grid min-h-11 cursor-pointer gap-1 rounded-[10px] border-l-[3px] border-(--mod-calendar) bg-(--flat-chip) px-2 py-1.5 select-none md:max-lg:px-1.5 hover:bg-(--primary-tint)",
        block.displaced && "border border-dashed border-(--control-edge) bg-transparent", className)}>
      <span className="text-xs leading-4 font-medium tabular-nums">{from.time}–{to.time}{other && <span className="text-(--text-2)"> · {other}</span>}</span>
      <span className="text-sm leading-[18px] font-semibold wrap-anywhere">{block.taskTitle}</span>
      <BlockStates block={block} />
    </div>
  );
}

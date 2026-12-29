"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Ellipsis, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { hubKey } from "@/modules/hubs/queries";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { useClock } from "@/modules/hubs/ui/useClock";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { isCode, messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/Checkbox";
import { ConfirmDelete } from "@/shared/ui/ConfirmDelete";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "@/shared/ui/Menu";
import { toast } from "@/shared/ui/Toast";
import { useRowFocus } from "@/shared/ui/useRowFocus";
import { cn } from "@/shared/ui/utils";
import type { MilestoneDTO } from "../domain";
import { useWork } from "../overview-queries";
import { MilestoneSheet } from "./MilestoneSheet";
import { LongList, Part } from "./Part";

type Asked = { what: "edit" | "delete"; milestone: MilestoneDTO; open: boolean };

/** The days that the whole hub has to remember. Everybody in it can add, change and finish them. */
export function Milestones({ hubId }: { hubId: string }) {
  const work = useWork(hubId), cache = useQueryClient(), { now, timezone } = useClock();
  const today = localParts(now, timezone).date;
  const box = useRef<HTMLDivElement>(null);
  useRowFocus(box);
  const [adding, setAdding] = useState(false), [showDone, setShowDone] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  /** The ones being ticked, with what they will be. */
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const list = work.data?.milestones ?? [], open = list.filter(({ doneAt }) => !doneAt), done = list.filter(({ doneAt }) => doneAt);
  const refresh = () => cache.invalidateQueries({ queryKey: hubKey(hubId) });

  async function newest(id: string): Promise<MilestoneDTO> {
    const { data, error } = await work.refetch();
    if (error) throw error;
    const one = data?.milestones.find((milestone) => milestone.id === id);
    if (!one) throw new ApiError("NOT_FOUND", 404);
    return one;
  }
  async function tick({ id, title, version }: MilestoneDTO, to: boolean, undo = true) {
    if (id in ticked) return;
    setTicked((all) => ({ ...all, [id]: to }));
    try {
      const saved = await api<MilestoneDTO>("PATCH", `/milestones/${id}`, { done: to }, { version });
      if (undo) toast({ title: to ? `Đã xong mốc “${title}”` : `Đã mở lại mốc “${title}”`, tone: "success", action: { label: "Hoàn tác", onClick: () => void tick(saved, !to, false) } });
    } catch (error) {
      toast({ title: `Chưa đổi được mốc “${title}”`, tone: "error", description: isCode(error, "VERSION_CONFLICT") ? "Mốc này vừa được sửa ở nơi khác. Xem lại bản mới rồi thử lại."
        : isCode(error, "NOT_FOUND") ? "Mốc này đã bị xóa ở nơi khác." : messageOf(error) });
    }
    await refresh();
    setTicked(({ [id]: _, ...rest }) => rest);
  }

  const row = (one: MilestoneDTO) => (
    <li key={one.id} data-row="" className="flex min-h-14 items-center gap-2 border-b border-(--separator) py-1.5 last:border-0">
      <Checkbox className="min-w-0 flex-1" checked={ticked[one.id] ?? !!one.doneAt} onCheckedChange={(to) => void tick(one, to === true)}
        label={<><span className={cn("block font-medium wrap-anywhere", one.doneAt && "font-normal text-(--text-2)")}>{one.title}<span className="sr-only">, </span></span><span className="block text-[0.8125rem] text-(--text-2)">{dayLabel(one.dueOn, today)}</span></>} />
      {!one.doneAt && one.dueOn < today && <Badge tone="overdue">Quá ngày</Badge>}
      <Menu align="end" trigger={<IconButton label={`Tùy chọn cho mốc ${one.title}`}><Ellipsis aria-hidden /></IconButton>}>
        <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setAsked({ what: "edit", milestone: one, open: true })}>Sửa</MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Trash2 aria-hidden />} danger onSelect={() => setAsked({ what: "delete", milestone: one, open: true })}>Xóa</MenuItem>
      </Menu>
    </li>
  );
  const close = (next: boolean) => setAsked((now) => now && { ...now, open: next });
  const target = asked && (list.find(({ id }) => id === asked.milestone.id) ?? asked.milestone);
  return (
    <Part guide="hub-milestones" title="Mốc" side={work.data && <Button onClick={() => setAdding(true)}><Plus aria-hidden />Thêm mốc</Button>}>
      <div ref={box} tabIndex={-1} className="outline-none">
        {!work.data ? <QueryState what="mốc" error={work.error} retry={work.refetch} /> : (
          <>
            {!list.length && <p className="text-sm text-(--text-2)">Chưa có mốc nào. Thêm ngày nộp bài hoặc ngày thuyết trình để cả nhóm cùng nhớ.</p>}
            {!open.length && done.length > 0 && <p className="text-sm text-(--text-2)">Mọi mốc đều đã xong.</p>}
            <LongList label="Danh sách mốc" long={open.length + (showDone ? done.length : 0) > 6}>
              {open.length > 0 && <ul>{open.map(row)}</ul>}
              {done.length > 0 && (
                <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} className="mt-1 flex min-h-9 items-center gap-1 rounded-full text-[0.8125rem] font-semibold text-(--glass-accent-ink) pointer-coarse:min-h-11">
                  <ChevronDown aria-hidden className={cn("size-4", !showDone && "-rotate-90")} />Đã xong ({done.length})
                </button>
              )}
              {showDone && <ul aria-label="Mốc đã xong">{done.map(row)}</ul>}
            </LongList>
          </>
        )}
      </div>
      <MilestoneSheet open={adding} onOpenChange={setAdding} hubId={hubId} milestone={null} reload={() => Promise.reject(new ApiError("NOT_FOUND", 404))} />
      {asked?.what === "edit" && <MilestoneSheet key={asked.milestone.id} open={asked.open} onOpenChange={close} hubId={hubId} milestone={target} reload={() => newest(asked.milestone.id)} />}
      {asked?.what === "delete" && (
        <ConfirmDelete open={asked.open} onOpenChange={close} title={`Xóa mốc “${target!.title}”?`} description="Mốc biến mất với cả nhóm và không khôi phục được. Task không bị ảnh hưởng."
          version={target!.version} returnFocus={box} reload={() => newest(asked.milestone.id)} run={async (opts) => {
            await api("DELETE", `/milestones/${asked.milestone.id}`, undefined, opts);
            void refresh();
          }} />
      )}
    </Part>
  );
}

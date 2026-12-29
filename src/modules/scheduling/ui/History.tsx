"use client";

import { CircleAlert, History as HistoryIcon, Undo2 } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/http/problems";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Sheet } from "@/shared/ui/Sheet";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Skeleton } from "@/shared/ui/Skeleton";
import type { UndoDTO } from "../dto";
import { useHistory, useUndo } from "../queries";
import { keptText, momentText, TRIGGER_NAMES, undoText } from "../view";

/** The proposals that were applied, newest first. The newest one can be taken back. */
export function History({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { timezone } = usePerson(), viewer = { timezone, today: localParts(useNow(), timezone).date };
  const { data, error, refetch } = useHistory(open), undo = useUndo();
  const [busy, setBusy] = useState(false), [result, setResult] = useState<UndoDTO | null>(null);
  async function takeBack(id: string) {
    setBusy(true);
    setResult(await undo(id));
    setBusy(false);
  }
  return (
    <Sheet open={open} onOpenChange={(next) => { setResult(null); onOpenChange(next); }} title="Lịch sử xếp lịch" description="Hoàn tác được lần áp dụng gần nhất.">
      <div className="grid gap-3 text-sm">
        {/* The message at the bottom goes away; what had to stay as it is can be read here for as long as this is open. */}
        <div role="status" className="grid gap-1 rounded-2xl bg-(--flat-chip) p-3 empty:hidden">
          {result && <p className="font-semibold">{undoText(result).title}</p>}
          {result && result.kept.length > 0 && <><p>Các phiên này được giữ nguyên:</p><ul className="grid list-disc gap-1 pl-5">{result.kept.map((one) => <li key={one.blockId} className="wrap-anywhere">{keptText(one)}</li>)}</ul></>}
        </div>
        {!data ? (
          error
            ? <EmptyState icon={<CircleAlert />} title="Chưa tải được lịch sử" description={messageOf(error)} action={<Button onClick={() => void refetch()}>Thử lại</Button>} />
            : <div role="status" aria-busy="true" aria-label="Đang tải lịch sử" className="grid gap-2"><Skeleton className="h-14 rounded-2xl" /><Skeleton className="h-14 rounded-2xl" /></div>
        ) : !data.length ? (
          <EmptyState icon={<HistoryIcon />} title="Chưa có lần xếp lịch nào" description="Mỗi lần bạn áp dụng một đề xuất, nó sẽ được ghi ở đây." />
        ) : (
          <ul className="grid gap-2">
            {data.map(({ id, trigger, state, appliedAt, changes, undoable }) => (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-(--flat-chip) p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{TRIGGER_NAMES[trigger]}</p>
                  <p className="text-[0.8125rem] text-(--text-2)">{changes} thay đổi, lúc {momentText(appliedAt, viewer)}{state === "undone" && ". Đã hoàn tác"}</p>
                </div>
                {undoable && <Button loading={busy} onClick={() => void takeBack(id)}><Undo2 aria-hidden />Hoàn tác</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

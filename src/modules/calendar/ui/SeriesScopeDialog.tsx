"use client";

import { useState, type ReactNode } from "react";
import { fieldErrors, isCode, messageOf } from "@/shared/http/problems";
import { useSaveKey } from "@/shared/http/useSaveKey";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { RadioList } from "@/shared/ui/RadioList";
import type { Scope } from "./SeriesForm";

export interface SeriesScopeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Which session was picked, such as "T2, 28/12/2026, 07:30–09:30". */
  session: string;
  confirm: string;
  /** For deleting: the button is red, and the choices say what cannot be undone. */
  danger?: boolean;
  version: number;
  /** Does it for the chosen scope, and closes the dialog. An error is told here. */
  run: (scope: Scope, opts: { version: number; idempotencyKey: string }) => Promise<void>;
  /** Loads the newest version after a conflict. */
  reload: () => Promise<unknown>;
  /** Why only this session can be meant; takes the place of the choices. */
  onlyOne?: string;
  /** Goes under the choices. */
  extra?: ReactNode;
  /** Takes the place of the choices while the series is not there yet. */
  loading?: ReactNode;
}

/** Asks which sessions of a weekly series are meant. */
export function SeriesScopeDialog({ open, onOpenChange, title, session, confirm, danger, version, run, reload, onlyOne, extra, loading }: SeriesScopeDialogProps) {
  const saveKey = useSaveKey();
  const [scope, setScope] = useState<Scope>("one");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [was, setWas] = useState(open);
  if (was !== open) { // every question starts at the smallest answer
    setWas(open);
    if (open) { setScope("one"); setFailure(""); }
  }
  async function go() {
    setBusy(true);
    setFailure("");
    try {
      await run(scope, { version, idempotencyKey: saveKey.keyFor([version, session, scope]) });
      saveKey.saved();
    } catch (error) {
      if (isCode(error, "VERSION_CONFLICT")) {
        await reload().catch(() => {});
        setFailure(`Lịch này vừa được sửa ở nơi khác. Đã tải bản mới nhất; bấm ${confirm} lần nữa nếu bạn vẫn muốn.`);
      } else setFailure(Object.values(fieldErrors(error))[0]?.[0] ?? messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }} title={title} description={session || undefined}
      footer={<>
        <Button disabled={busy} onClick={() => onOpenChange(false)}>Hủy</Button>
        <Button variant={danger ? "danger" : "primary"} loading={busy} disabled={Boolean(loading)} onClick={() => void go()}>{confirm}</Button>
      </>}>
      {loading || (onlyOne ? <p className="text-sm">{onlyOne}</p> : (
        <RadioList label={title} value={scope} onValueChange={(next) => { setScope(next); setFailure(""); }} options={[
          { value: "one", label: "Chỉ buổi này", hint: danger ? "Khôi phục được trong danh sách các buổi." : undefined },
          { value: "following", label: "Buổi này và các buổi sau", hint: danger ? "Không khôi phục được." : undefined },
          { value: "all", label: "Tất cả các buổi", hint: danger ? "Cả những buổi đã qua. Không khôi phục được." : "Cả những buổi đã qua." },
        ]} />
      ))}
      {!loading && extra}
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
    </Dialog>
  );
}

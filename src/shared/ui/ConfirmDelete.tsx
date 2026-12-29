"use client";

import { useState } from "react";
import { isCode, messageOf } from "../http/problems";
import { useSaveKey } from "../http/useSaveKey";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import type { ModalProps } from "./ModalPanel";

export interface ConfirmDeleteProps extends Pick<ModalProps, "open" | "onOpenChange" | "title" | "returnFocus"> {
  /** What goes with it, and what stays. */
  description: string;
  version: number;
  /** Deletes it and takes it out of the cache. The options go to `api` as they are. */
  run: (opts: { version: number; idempotencyKey: string }) => Promise<unknown>;
  /** Loads the newest version after a conflict. */
  reload: () => Promise<unknown>;
}

/** Asks before something is deleted, and stays open until it is: a failure is told here, and nothing is behind it that the
    focus could go back to by mistake. */
export function ConfirmDelete({ open, onOpenChange, title, description, version, run, reload, returnFocus }: ConfirmDeleteProps) {
  const saveKey = useSaveKey();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const change = (next: boolean) => {
    if (busy) return;
    setFailure("");
    onOpenChange(next);
  };
  async function confirm() {
    setBusy(true);
    setFailure("");
    try {
      await run({ version, idempotencyKey: saveKey.keyFor(version) });
      saveKey.saved();
      onOpenChange(false);
    } catch (error) {
      if (isCode(error, "VERSION_CONFLICT")) {
        await reload().catch(() => {});
        setFailure("Nội dung này vừa được sửa ở nơi khác. Đã tải bản mới nhất; bấm Xóa lần nữa nếu bạn vẫn muốn xóa.");
      } else setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={change} title={title} description={description} returnFocus={returnFocus}
      footer={<><Button disabled={busy} onClick={() => change(false)}>Hủy</Button><Button variant="danger" loading={busy} onClick={confirm}>Xóa</Button></>}>
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{failure}</p>
    </Dialog>
  );
}

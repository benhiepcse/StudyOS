"use client";

import type { ReactNode } from "react";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import type { ModalProps } from "@/shared/ui/ModalPanel";
import { useHubCommand } from "./useHubCommand";

export interface ConfirmCommandProps<T> extends Pick<ModalProps, "open" | "onOpenChange" | "title" | "returnFocus"> {
  /** What will happen, before the button that makes it happen. */
  description: string;
  children?: ReactNode;
  /** The name of the button. */
  action: string;
  danger?: boolean;
  request: { method: "POST" | "PUT" | "DELETE"; path: string; body?: unknown };
  onDone?: (data: T) => void;
}

/** Asks before a command, and stays open until it is done: a failure is told here. */
export function ConfirmCommand<T>({ open, onOpenChange, title, returnFocus, description, children, action, danger, request, onDone }: ConfirmCommandProps<T>) {
  const command = useHubCommand();
  const change = (next: boolean) => {
    if (command.busy) return;
    command.forget();
    onOpenChange(next);
  };
  async function confirm() {
    const done = await command.run<T>(request.method, request.path, request.body);
    if (!done) return;
    onOpenChange(false);
    onDone?.(done.data);
  }
  return (
    <Dialog open={open} onOpenChange={change} title={title} description={description} returnFocus={returnFocus}
      footer={<><Button disabled={command.busy} onClick={() => change(false)}>Hủy</Button><Button variant={danger ? "danger" : "primary"} loading={command.busy} onClick={confirm}>{action}</Button></>}>
      {children}
      <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{command.failure}</p>
    </Dialog>
  );
}

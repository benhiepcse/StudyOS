"use client";

import * as T from "@radix-ui/react-toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useSyncExternalStore, type MouseEvent } from "react";
import { Glass } from "../glass/Glass";
import { closeToast, leaveEscape, removeToast, subscribeToasts, toastItems, type ToastItem } from "./toastStore";
import "./overlay.css";

export { toast, type ToastOptions } from "./toastStore";

const NONE: ToastItem[] = [];
/** A press on a toast leaves the focus where it is, such as in the field of an open dialog. */
const keepFocus = (e: MouseEvent) => e.preventDefault();
const EXIT = 200; // ms, a little longer than --time-exit

/** Draws the toasts, newest at the bottom. Mount it once, near the root. F8 moves the focus to it.

    With a dialog or a sheet open, toasts are read out and can be pressed, but F8 does nothing (see ModalPanel): the dialog
    keeps the keyboard. Escape closes the dialog, and then F8 works. Two rules follow from that and from toasts going away:
    - An error about something in a dialog is shown in that dialog, not in a toast.
    - Nothing is possible only through a toast: what "Hoàn tác" undoes can be undone elsewhere too, such as in the trash. */
export function Toaster() {
  const items = useSyncExternalStore(subscribeToasts, toastItems, () => NONE);
  return (
    <T.Provider label="Thông báo" swipeDirection="right">
      {items.map((item) => <ToastCard key={item.id} {...item} />)}
      {/* Pressable over the dimmed page, gaps included. */}
      <T.Viewport label="Thông báo ({hotkey})" onMouseDown={keepFocus}
        className="pointer-events-auto fixed right-4 bottom-[max(16px,env(safe-area-inset-bottom),var(--toast-lift,0px))] z-(--z-toast) flex w-[min(340px,calc(100vw-32px))] flex-col gap-2 rounded-2xl max-sm:right-1/2 max-sm:translate-x-1/2" />
    </T.Provider>
  );
}

function ToastCard({ id, open, title, description, tone, action }: ToastItem) {
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <T.Root asChild open={open} duration={action || tone === "error" ? 10_000 : 5_000} type={tone === "error" ? "foreground" : "background"}
      style={{ pointerEvents: "auto" }} // Radix turns off a toast that is older than an open dialog
      onMouseDown={keepFocus}
      onEscapeKeyDown={(e) => { if ((e.target as Element).closest("[role=dialog]")) leaveEscape(e); }}
      onOpenChange={(next) => {
        if (next) return;
        closeToast(id);
        setTimeout(() => removeToast(id), EXIT);
      }}>
      <Glass as="li" material="elevated" radius={16}
        className="overlay toast flex min-h-12 list-none items-center gap-2.5 py-2 pr-2 pl-4">
        {tone && <Icon aria-hidden className="size-5 shrink-0" style={{ color: tone === "error" ? "var(--glass-danger-ink)" : "var(--glass-success-ink)" }} />}
        <div className="min-w-0 flex-1">
          <T.Title className="text-sm font-semibold">{title}</T.Title>
          {description && <T.Description className="text-[0.8125rem] text-(--text-2)">{description}</T.Description>}
        </div>
        {action && (
          <T.Action altText={action.label} onClick={action.onClick}
            className="h-8 shrink-0 rounded-full bg-(--flat-chip) px-3 text-[0.8125rem] font-semibold text-(--glass-accent-ink) pointer-coarse:h-11">
            {action.label}
          </T.Action>
        )}
        <T.Close aria-label="Đóng thông báo"
          className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-(--flat-chip) pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </T.Close>
      </Glass>
    </T.Root>
  );
}

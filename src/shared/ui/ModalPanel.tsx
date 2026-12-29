"use client";

import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import { Glass } from "../glass/Glass";
import { GlassScope } from "../glass/scope";
import { useSheetDrag } from "./sheetDrag";
import { takeEscape } from "./toastStore";
import { cn } from "./utils";
import "./overlay.css";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** The actions, right-aligned; the confirming one last. Buttons here may be glass or solid. */
  footer?: ReactNode;
  /** Room for two columns from 768 px. For a preview or a comparison, not for a form. */
  wide?: boolean;
  children?: ReactNode;
  /** Gets the focus on closing when the control that opened the panel is gone, such as the list of a deleted row. Without
      it that is the panel around this one, or else the page's <main>. */
  returnFocus?: RefObject<HTMLElement | null>;
}

/** The control used last, by mouse or by key: Safari does not focus a button that is pressed with the mouse, and one in a
    menu or popover can be gone, focus and all, before the dialog that it opens is there. */
let used: HTMLElement | null = null;
if (typeof document !== "undefined") {
  const remember = (e: Event) => { used = (e.target as Element).closest<HTMLElement>("button, a[href], [role^=menuitem]"); };
  document.addEventListener("pointerdown", remember, true);
  document.addEventListener("keydown", (e) => {
    remember(e);
    // F8 goes to the toasts, but an open dialog takes the focus back at once and selects the text of its field.
    if (e.key === "F8" && (e.target as Element).closest("[data-modal]")) e.stopPropagation();
  }, true);
}

/** What opened the panel, best first. In a menu or a popover, which usually closes, that is followed by its button. */
function currentOpeners(): HTMLElement[] {
  const active = document.activeElement as HTMLElement | null;
  // The used control counts only where the browser gave the focus to nothing, or to the panel around the control, as
  // Safari does. A focus that is elsewhere is newer.
  const nowhere = !active || active === document.body;
  let el = used && (nowhere || active.contains(used)) ? used : nowhere ? null : active;
  const list: HTMLElement[] = [];
  while (el) {
    list.push(el);
    const panel: Element | null = el.closest("[role=menu], [role=dialog]"), id = panel?.getAttribute("aria-labelledby");
    el = !id ? null : panel!.matches("[role=menu]") ? document.getElementById(id) : document.querySelector<HTMLElement>(`[data-popover-trigger="${id}"]`);
  }
  return list;
}

/** Where a panel was opened from. `around` is the dialog that its openers are in. */
interface Origin { openers: HTMLElement[]; around: HTMLElement | null; returnFocus?: RefObject<HTMLElement | null> }
/** Kept for closed panels too: one that opened another can be gone before it. */
const origins = new WeakMap<Element, Origin>();

/** Focuses the first of the openers that can still take it, or else returnFocus, or the dialog around them. When that
    dialog is closed as well, the same goes for its own openers. <main> comes last. */
function giveBackFocus({ openers, around, returnFocus }: Origin) {
  for (const el of openers) {
    el.focus();
    if (document.activeElement === el) return;
  }
  const before = around && !around.isConnected ? origins.get(around) : undefined;
  if (before && !returnFocus?.current) return giveBackFocus(before);
  const rest = returnFocus?.current ?? (around?.isConnected ? around : null) ?? document.querySelector("main");
  if (rest && rest.tabIndex < 0) rest.tabIndex = -1; // makes a list or <main> focusable
  rest?.focus({ preventScroll: true });
}

/** The frosted panel that Dialog and Sheet share: a dimmed page, a title, scrolling content, a footer. */
export function ModalPanel({ open, onOpenChange, title, description, footer, wide, children, returnFocus, sheet = false }: ModalProps & { sheet?: boolean }) {
  const origin = useRef<Origin>({ openers: [], around: null });
  const drag = useSheetDrag(open, () => onOpenChange(false));

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="overlay-dim" />
        <D.Content asChild {...(!description && { "aria-describedby": undefined })}
          onOpenAutoFocus={(e) => {
            const openers = currentOpeners();
            origin.current = { openers, around: openers.at(-1)?.closest<HTMLElement>("[data-modal]") ?? null, returnFocus };
            origins.set(e.currentTarget as Element, origin.current);
            // The field that the panel is for, when something else comes before it.
            const first = (e.currentTarget as Element).querySelector<HTMLElement>("[data-first-focus]");
            if (first) { e.preventDefault(); first.focus(); }
          }}
          onCloseAutoFocus={(e) => { e.preventDefault(); giveBackFocus(origin.current); }}
          onKeyDown={takeEscape(() => onOpenChange(false))}>
          <Glass data-modal="" material="elevated" radius={sheet ? 28 : 24}
            className={cn("overlay fixed z-(--z-overlay) flex flex-col outline-none", sheet
              ? "sheet inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] max-h-[calc(100dvh-48px-env(safe-area-inset-bottom))]"
              : ["inset-0 m-auto h-fit max-h-[calc(100dvh-32px)]", wide ? "w-[min(980px,calc(100vw-32px))]" : "w-[min(400px,calc(100vw-32px))]"])}>
            <div {...(sheet && drag)} className={cn("relative px-6 pb-3", sheet ? "touch-none pt-7" : "pt-6")}>
              {sheet && <span aria-hidden className="absolute top-2.5 left-1/2 h-[5px] w-9 -translate-x-1/2 rounded-full bg-(--control-edge) opacity-60" />}
              <D.Title className="pr-10 text-[1.0625rem] leading-6 font-semibold">{title}</D.Title>
              {description && <D.Description className="mt-1 text-sm text-(--text-2)">{description}</D.Description>}
            </div>
            {children && <div className="grid min-h-0 gap-4 overflow-y-auto px-6 py-2">{children}</div>}
            {footer && (
              <div className="flex flex-wrap justify-end gap-2 px-6 pt-3 pb-5"><GlassScope value="footer">{footer}</GlassScope></div>
            )}
            {!footer && <div className="h-4 shrink-0" />}
            {/* Last, so that opening the panel puts the focus on the first field, or on the safe answer of a question. */}
            <D.Close aria-label="Đóng"
              className={cn("absolute right-4 z-10 grid size-9 place-items-center rounded-full hover:bg-(--flat-chip) pointer-coarse:right-3 pointer-coarse:size-11", sheet ? "top-5" : "top-4")}>
              <X aria-hidden className="size-[18px]" />
            </D.Close>
          </Glass>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

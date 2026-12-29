"use client";

import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection } from "@dnd-kit/core";
import { createContext, use, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/shared/ui/utils";
import type { HubTaskDTO } from "../domain";
import { placeIn, sameSlot, slotOf, stepSlot, type Group, type Slot } from "../plan";

/** `groups` is what was there when the card was lifted: news from the server must not move cards under the pointer. */
interface Drag { task: HubTaskDTO; byKey: boolean; groups: Group[]; slot: Slot | null }
interface Shared { drag: Drag | null; hint: string; open: (task: HubTaskDTO) => void; onKeyDown: (e: KeyboardEvent, task: HubTaskDTO) => void; onBlur: () => void }
const DragContext = createContext<Shared | null>(null);

const REACH = 12; // px beside a group that still belong to it, so that the gap between two columns is no hole
const ABOVE = 80; // px over the first group; further up letting go changes nothing

/** The group under the pointer, or the closest one above it, and the card that the lifted one would stand before. The cards are
    measured here instead of being drop targets of their own: that stays right while a column scrolls, and is cheap with 200 of them. */
const findSlot: CollisionDetection = ({ active, pointerCoordinates: at, droppableContainers, droppableRects }) => {
  let best: (typeof droppableContainers)[number] | null = null, distance = Infinity;
  for (const group of at ? droppableContainers : []) {
    const box = droppableRects.get(group.id);
    if (!box || at!.x < box.left - REACH || at!.x > box.right + REACH || box.top - at!.y > ABOVE) continue;
    const away = Math.max(box.top - at!.y, at!.y - box.bottom, 0);
    if (away < distance) [best, distance] = [group, away];
  }
  if (!best) return [];
  const next = [...best.node.current?.querySelectorAll<HTMLElement>("[data-task]") ?? []].find((card) => {
    const box = card.getBoundingClientRect();
    return card.dataset.task !== active.id && box.top + box.height / 2 > at!.y;
  });
  return [{ id: best.id, data: { before: next?.dataset.task ?? null } }];
};
/** A card that is let go of glides to its place instead of jumping there. */
const GLIDE = { duration: 220, easing: "cubic-bezier(.2, .9, .3, 1)" };
const glides = () => typeof window !== "undefined" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
const quiet = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

export interface DragCardsProps {
  groups: Group[];
  /** The groups lie under each other, not side by side. */
  stacked?: boolean;
  onMove: (task: HubTaskDTO, to: Slot) => void;
  onOpen: (task: HubTaskDTO) => void;
  /** The card that follows the pointer. */
  overlay: (task: HubTaskDTO) => ReactNode;
  children: (groups: Group[]) => ReactNode;
}

/**
 * Moves cards between and within groups: with the mouse, with a finger that rests on a card first (so that a swipe still scrolls),
 * and with the keyboard (Space lifts, arrows move, Space drops, Escape gives up). While a card is lifted nothing on the page
 * shifts: a line shows where it would go. The menu of a card does the same things without dragging.
 */
export function DragCards({ groups, stacked = false, onMove, onOpen, overlay, children }: DragCardsProps) {
  const id = useId(), box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null), [said, setSaid] = useState("");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }));
  const follow = useFollow(box);

  const where = ({ groups }: Drag, slot: Slot) => {
    const { group, others, index } = placeIn(groups, drag?.task.id ?? "", slot);
    return `${group.name}, vị trí ${index + 1} trên ${others.length + 1}`;
  };
  const start = (task: HubTaskDTO, byKey: boolean) => {
    const next = { task, byKey, groups, slot: slotOf(groups, task.id) };
    setDrag(next);
    const { group, others, index } = placeIn(groups, task.id, next.slot!);
    setSaid(`Đã nhấc “${task.title}”. ${group.name}, vị trí ${index + 1} trên ${others.length + 1}.`);
  };
  const cancel = () => {
    if (!drag) return;
    setSaid(`Đã hủy. “${drag.task.title}” ở chỗ cũ.`);
    setDrag(null);
  };
  const drop = (slot: Slot | null) => {
    if (!drag) return;
    if (!slot || sameSlot(slot, slotOf(drag.groups, drag.task.id))) return cancel();
    setSaid(`Đã thả “${drag.task.title}” vào ${where(drag, slot)}.`);
    setDrag(null);
    if (drag.byKey) follow(drag.task.id);
    onMove(drag.task, slot);
  };

  function onKeyDown(e: KeyboardEvent, task: HubTaskDTO) {
    const lifted = drag?.byKey && drag.task.id === task.id;
    if (!lifted) {
      if (e.key !== " " || drag) return;
      e.preventDefault(); // Enter still opens the task
      if (!e.repeat) start(task, true);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) drop(drag.slot);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const slot = stepSlot(drag.groups, task.id, drag.slot!, e.key, stacked);
      setDrag({ ...drag, slot });
      setSaid(`${where(drag, slot)}.`);
    }
  }

  // The line can be outside what is scrolled into view.
  const line = drag?.byKey ? `${drag.slot?.group} ${drag.slot?.before}` : null;
  useEffect(() => { if (line) box.current?.querySelector("[data-drop-line]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [line]);

  const slotFrom = (hits: { id: string | number; data?: Record<string, unknown> }[] | null): Slot | null =>
    hits?.[0] ? { group: String(hits[0].id), before: (hits[0].data?.before as string | null) ?? null } : null;
  const track = (hits: Parameters<typeof slotFrom>[0]) => setDrag((old) => {
    const slot = slotFrom(hits);
    return !old || old.byKey || sameSlot(old.slot, slot) ? old : { ...old, slot };
  });
  // Moving the line draws no card anew: with 1000 tasks on the board that took most of a second on a slow computer.
  const shown = drag?.groups ?? groups, cards = useMemo(() => children(shown), [children, shown]);
  return (
    <DndContext id={id} sensors={sensors} collisionDetection={findSlot} accessibility={{ announcements: quiet, screenReaderInstructions: { draggable: "" } }}
      onDragStart={({ active }) => { const task = groups.flatMap((group) => group.tasks).find((one) => one.id === active.id); if (task) start(task, false); }}
      onDragMove={({ collisions }) => track(collisions)} onDragOver={({ collisions }) => track(collisions)}
      onDragEnd={({ collisions }) => drop(slotFrom(collisions))} onDragCancel={cancel}>
      <DragContext value={{ drag, hint: `${id}-hint`, open: onOpen, onKeyDown, onBlur: () => { if (drag?.byKey) cancel(); } }}>
        <div ref={box} tabIndex={-1} className="min-w-0 outline-none">{cards}</div>
      </DragContext>
      <p id={`${id}-hint`} hidden>Enter để mở. Phím cách để nhấc thẻ, phím mũi tên để đổi chỗ, phím cách để thả, Esc để hủy.</p>
      <p role="status" aria-live="assertive" className="sr-only">{said}</p>
      <DragOverlay dropAnimation={glides() ? GLIDE : null}>{drag && !drag.byKey ? <div className="cursor-grabbing rounded-2xl bg-(--surface) shadow-(--glass-shadow)">{overlay(drag.task)}</div> : null}</DragOverlay>
    </DndContext>
  );
}

/** A card that goes to another group is drawn anew there, and with it goes the focus. This puts it back on the card, also when
    the server sends it back a moment later, for as long as the person has not moved on. */
let followed: { id: string; until: number } | null = null; // the last card only, whichever way it was moved
const FOLLOW_MS = 5000;
export function useFollow(box: React.RefObject<HTMLElement | null>) {
  const look = () => {
    if (followed && Date.now() > followed.until) followed = null;
    const id = followed?.id, active = document.activeElement;
    if (!id || active?.closest("[role=menu]")) return;
    const card = box.current?.querySelector<HTMLElement>(`[data-task="${id}"]`);
    if (active && active !== document.body && active !== box.current) {
      if (!card?.contains(active)) followed = null;
    } else (card?.querySelector<HTMLElement>("button") ?? box.current)?.focus({ preventScroll: !card });
  };
  useEffect(look);
  return (id: string) => {
    followed = { id, until: Date.now() + FOLLOW_MS };
    setTimeout(look, 80); // a menu that closes gives the focus back first
  };
}

const Line = () => <span data-drop-line aria-hidden className="pointer-events-none absolute inset-x-1 h-[3px] rounded-full bg-primary" />;

/** The cards of one group. The whole list takes a dropped card, however short it is. */
export function CardList({ group, empty, className, children }: { group: Group; empty: string; className?: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: group.key }), { drag } = use(DragContext)!;
  const aimed = drag?.slot?.group === group.key && !sameSlot(drag.slot, slotOf(drag.groups, drag.task.id));
  return (
    <ul ref={setNodeRef} aria-label={group.name} className={cn("relative grid min-h-14 content-start gap-2.5", className)}>
      {children}
      {!group.tasks.length && (
        <li className={cn("grid min-h-14 place-items-center rounded-2xl border border-dashed border-(--control-edge) px-3 text-[0.8125rem] text-(--text-2)", aimed && "border-2 border-solid border-primary")}>{empty}</li>
      )}
      {aimed && drag.slot!.before === null && group.tasks.length > 0 && <li aria-hidden className="relative -mt-1.5 h-0"><Line /></li>}
    </ul>
  );
}

/** One card: pressing it opens the task, holding it lifts it. `menu` stands beside the button, not in it. */
export function DragCard({ task, menu, children }: { task: HubTaskDTO; menu: ReactNode; children: ReactNode }) {
  const { drag, hint, open, onKeyDown, onBlur } = use(DragContext)!, { setNodeRef, listeners } = useDraggable({ id: task.id });
  const lifted = drag?.task.id === task.id;
  const aimed = drag?.slot?.before === task.id && !sameSlot(drag.slot, slotOf(drag.groups, drag.task.id));
  return (
    <li ref={setNodeRef} data-task={task.id} className="relative min-w-0 scroll-my-3">
      {aimed && <span className="absolute inset-x-0 -top-[7px]"><Line /></span>}
      <button type="button" {...listeners} aria-describedby={hint} onClick={() => open(task)} onKeyDown={(e) => onKeyDown(e, task)}
        onKeyUp={(e) => { if (e.key === " ") e.preventDefault(); }} onBlur={onBlur}
        className={cn("flat-button block w-full rounded-2xl bg-(--flat-chip) text-left -outline-offset-2 select-none [-webkit-touch-callout:none] touch-manipulation",
          lifted && (drag!.byKey ? "outline-3 outline-primary" : "opacity-40"))}>
        {children}
      </button>
      {menu}
    </li>
  );
}

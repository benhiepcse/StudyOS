"use client";

import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { createContext, use, useCallback, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/shared/ui/utils";
import { childrenOf, moveText, moveTopic, sameSpot, spotAt, spotOf, type Spot, type TopicDTO, type Zone } from "../tree";

interface Aim { target: string; zone: Zone; spot: Spot; problem: string }
interface Shared { drag: string | null; aim: Aim | null; topics: TopicDTO[]; onStep: (topic: TopicDTO, key: string) => void }
const DragContext = createContext<Shared | null>(null);
const LIST = "topic-tree";

const quiet = { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined };

/** The row under the pointer and which third of it. Rows are measured here, not registered: that stays right while the page scrolls. */
const findRow: CollisionDetection = ({ pointerCoordinates: at, droppableContainers }) => {
  const list = droppableContainers.find(({ id }) => id === LIST)?.node.current;
  if (!at || !list) return [];
  const box = list.getBoundingClientRect();
  if (at.x < box.left - 40 || at.x > box.right + 40) return [];
  const rows = [...list.querySelectorAll<HTMLElement>("[data-topic]")];
  const row = rows.find((one) => one.getBoundingClientRect().bottom > at.y) ?? rows.at(-1);
  if (!row) return [];
  const { top, height } = row.getBoundingClientRect(), part = (at.y - top) / height;
  return [{ id: LIST, data: { target: row.dataset.topic, zone: part < .3 ? "before" : part > .7 ? "after" : "inside" } }];
};

/** What a press of an arrow key on the grip does: up and down among its siblings, left out of its parent, right into the one above. */
export function stepOf(topics: TopicDTO[], topic: TopicDTO, key: string): Spot | null {
  const { parentId, index } = spotOf(topics, topic.id), siblings = childrenOf(topics, parentId);
  if (key === "ArrowUp") return index ? { parentId, index: index - 1 } : null;
  if (key === "ArrowDown") return index < siblings.length - 1 ? { parentId, index: index + 1 } : null;
  if (key === "ArrowLeft" && parentId) { const parent = spotOf(topics, parentId); return { parentId: parent.parentId, index: parent.index + 1 }; }
  if (key === "ArrowRight" && index) { const above = siblings[index - 1]!.id; return { parentId: above, index: childrenOf(topics, above).length }; }
  return null;
}

/** Moves chapters and lessons by their grip. Nothing shifts while one is lifted: a line, or a frame, shows where it would go. */
export function DragTopics({ topics, isOpen, onMove, children }: { topics: TopicDTO[]; isOpen: (id: string) => boolean; onMove: (topic: TopicDTO, spot: Spot) => void; children: ReactNode }) {
  const id = useId(), [drag, setDrag] = useState<string | null>(null), [aim, setAim] = useState<Aim | null>(null), [said, setSaid] = useState("");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }));
  const lifted = topics.find((topic) => topic.id === drag);

  const aimAt = useCallback((hits: { data?: Record<string, unknown> }[] | null, moved: string): Aim | null => {
    const { target, zone } = (hits?.[0]?.data ?? {}) as { target?: string; zone?: Zone };
    const spot = target && zone ? spotAt(topics, moved, target, zone, isOpen) : null;
    if (!spot || sameSpot(spot, spotOf(topics, moved))) return null;
    const result = moveTopic(topics, moved, spot.parentId, spot.index);
    return { target: target!, zone: zone!, spot, problem: Array.isArray(result) ? "" : moveText(topics, result) };
  }, [topics, isOpen]);
  const track = (hits: Parameters<typeof aimAt>[0], moved: string) => setAim((old) => {
    const next = aimAt(hits, moved);
    return old?.target === next?.target && old?.zone === next?.zone ? old : next;
  });
  const go = useCallback((topic: TopicDTO, spot: Spot) => {
    const parent = topics.find((one) => one.id === spot.parentId);
    setSaid(`Đã chuyển “${topic.name}” tới vị trí ${spot.index + 1}${parent ? ` trong “${parent.name}”` : ""}.`);
    onMove(topic, spot);
  }, [topics, onMove]);
  const onStep = useCallback((topic: TopicDTO, key: string) => {
    const spot = stepOf(topics, topic, key);
    if (!spot) return setSaid("Không chuyển thêm được về hướng này.");
    const result = moveTopic(topics, topic.id, spot.parentId, spot.index);
    if (Array.isArray(result)) go(topic, spot); else setSaid(moveText(topics, result));
  }, [topics, go]);

  const shared = useMemo(() => ({ drag, aim, topics, onStep }), [drag, aim, topics, onStep]);
  return (
    <DndContext id={id} sensors={sensors} collisionDetection={findRow} accessibility={{ announcements: quiet, screenReaderInstructions: { draggable: "" } }}
      onDragStart={({ active }) => setDrag(String(active.id))}
      onDragMove={({ collisions, active }) => track(collisions, String(active.id))}
      onDragEnd={({ collisions, active }) => {
        const found = aimAt(collisions, String(active.id)), topic = topics.find((one) => one.id === active.id);
        setDrag(null);
        setAim(null);
        if (found && !found.problem && topic) go(topic, found.spot);
      }}
      onDragCancel={() => { setDrag(null); setAim(null); }}>
      <DragContext value={shared}>{children}</DragContext>
      <p id="topic-grip-hint" hidden>Phím mũi tên lên, xuống để đổi chỗ; trái để đưa ra ngoài; phải để đưa vào mục phía trên.</p>
      <p role="status" aria-live="assertive" className="sr-only">{said}</p>
      <DragOverlay dropAnimation={null}>
        {lifted && (
          <div className="w-fit max-w-80 cursor-grabbing rounded-2xl bg-(--surface) px-4 py-2.5 text-sm font-semibold shadow-(--glass-shadow)">
            <span className="block truncate">{lifted.name}</span>
            {aim?.problem && <span className="mt-1 block text-[0.8125rem] font-medium text-(--glass-danger-ink)">{aim.problem}</span>}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

export function TopicRows({ label, children }: { label: string; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: LIST });
  return <ul ref={setNodeRef} aria-label={label} className="relative">{children}</ul>;
}

/** Draws where the lifted one would go, over the row it is about. */
export function DropMark({ topic, indent }: { topic: TopicDTO; indent: number }) {
  const { aim } = use(DragContext)!;
  if (aim?.target !== topic.id) return null;
  const tone = aim.problem ? "danger" : "ok";
  return aim.zone === "inside"
    ? <span aria-hidden data-drop-mark={tone} className={cn("pointer-events-none absolute inset-0 rounded-xl border-2", aim.problem ? "border-destructive" : "border-primary")} />
    : <span aria-hidden data-drop-mark={tone} style={{ left: aim.zone === "after" && aim.spot.parentId === topic.id ? indent + 20 : indent }}
        className={cn("pointer-events-none absolute right-1 z-1 h-[3px] rounded-full", aim.zone === "before" ? "-top-[2px]" : "-bottom-[2px]", aim.problem ? "bg-destructive" : "bg-primary")} />;
}

/** The six dots at the start of a row. */
export function Grip({ topic }: { topic: TopicDTO }) {
  const { onStep } = use(DragContext)!, { setNodeRef, listeners } = useDraggable({ id: topic.id });
  return (
    <button ref={setNodeRef} type="button" {...listeners} aria-label={`Đổi chỗ ${topic.name}`} aria-describedby="topic-grip-hint"
      onKeyDown={(e: KeyboardEvent) => { if (!e.key.startsWith("Arrow")) return; e.preventDefault(); onStep(topic, e.key); }}
      className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-(--text-2) -outline-offset-2 select-none hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-8 [&_svg]:size-4">
      <GripVertical aria-hidden />
    </button>
  );
}
export const useLifted = () => use(DragContext)!.drag;

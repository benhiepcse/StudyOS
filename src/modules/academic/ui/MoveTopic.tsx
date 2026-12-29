"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Select } from "@/shared/ui/Select";
import { childrenOf, inOrder, MAX_LEVELS, moveText, moveTopic, spotOf, subtree, type Spot, type TopicDTO } from "../tree";

const TOP = "top";

/** Moves without dragging: into what, and after what. */
export function MoveTopic({ topic, topics, open, onOpenChange, onMove }: { topic: TopicDTO; topics: TopicDTO[]; open: boolean; onOpenChange: (open: boolean) => void; onMove: (spot: Spot) => void }) {
  const start = spotOf(topics, topic.id), [spot, setSpot] = useState(start);
  const own = subtree(topics, topic.id), height = Math.max(...own.map(({ level }) => level)) - own[0]!.level + 1;
  const parents = inOrder(topics).filter(({ id, level }) => !own.some((one) => one.id === id) && level + 1 + height <= MAX_LEVELS);
  const siblings = childrenOf(topics, spot.parentId).filter(({ id }) => id !== topic.id);
  const result = moveTopic(topics, topic.id, spot.parentId, spot.index), problem = Array.isArray(result) ? "" : moveText(topics, result);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Chuyển “${topic.name}”`}
      footer={<><Button onClick={() => onOpenChange(false)}>Hủy</Button><Button variant="primary" disabled={Boolean(problem)} onClick={() => { onOpenChange(false); onMove(spot); }}>Chuyển</Button></>}>
      <div className="grid gap-4">
        <Select label="Vào trong" value={spot.parentId ?? TOP}
          onValueChange={(value) => { const parentId = value === TOP ? null : value; setSpot({ parentId, index: childrenOf(topics, parentId).filter(({ id }) => id !== topic.id).length }); }}
          options={[{ value: TOP, label: "Ngay dưới môn học" }, ...parents.map(({ id, name, level }) => ({ value: id, label: `${"— ".repeat(level)}${name}` }))]} />
        <Select label="Vị trí" value={String(spot.index)} onValueChange={(index) => setSpot({ ...spot, index: Number(index) })}
          options={[{ value: "0", label: "Đầu tiên" }, ...siblings.map(({ name }, i) => ({ value: String(i + 1), label: `Sau “${name}”` }))]} />
        <p role="alert" className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
      </div>
    </Dialog>
  );
}

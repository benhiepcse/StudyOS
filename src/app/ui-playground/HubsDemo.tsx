"use client";

import { useState, useSyncExternalStore } from "react";
import type { VoteDTO } from "@/modules/hubs/domain";
import { HubCard } from "@/modules/hubs/ui/HubCard";
import { VoteCard } from "@/modules/hubs/ui/VoteCard";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { Section } from "./Section";

const HUBS = [
  { id: "demo-1", name: "Đồ án Web", color: "hub", icon: "code", description: "Trang bán sách cũ, nộp tuần 15", memberCount: 5 },
  { id: "demo-2", name: "Ôn thi Giải tích 2", color: "tasks", description: null, memberCount: 2 },
  { id: "demo-3", name: "Câu lạc bộ Robot, đội cơ khí và đội điện tử khóa 2026", color: "grades", icon: "rocket", description: "Lịch xưởng và phân công", memberCount: 18 },
] as const;
const voter = (name: string, choice: "yes" | "no" | null, voided = false) => ({ userId: name, name, choice, voided });
const HOUR = 3_600_000;

const never = () => () => {};

export function HubsDemo() {
  // The votes show the time that is left, which the server would write a moment earlier than the browser.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return (
    <Section title="Nhóm" note="Thẻ nhóm và biểu quyết nằm phẳng trên khung danh sách, nên nhóm có bao nhiêu người thì cũng chỉ có một mặt kính.">
      <Card className="grid gap-5">
        <ul className="grid gap-3 sm:grid-cols-2">{HUBS.map((hub) => <li key={hub.id}><HubCard hub={hub} /></li>)}</ul>
        {inBrowser && <Votes />}
      </Card>
    </Section>
  );
}

function Votes() {
  const [now] = useState(() => Date.now());
  const at = (hours: number) => new Date(now + hours * HOUR).toISOString();
  const vote: VoteDTO = {
    id: "demo-open", action: "remove_member", target: { id: "c", name: "Trần Văn Cường" }, openedBy: { id: "b", name: "Lê Thị Bình" },
    state: "open", cancelReason: null, createdAt: at(-20), closesAt: at(52), decidedAt: null, needed: 3, myChoice: null, cannotVote: null, canCancel: false,
    ballots: [voter("Lê Thị Bình", "yes"), voter("Phạm Dung", "yes"), voter("Hoàng Em", "no"), voter("Nguyễn Ánh", null), voter("Đỗ Giang", null, true)],
  };
  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      <VoteCard vote={vote}><div className="flex flex-wrap gap-2"><Button>Đồng ý</Button><Button>Không đồng ý</Button></div></VoteCard>
      <VoteCard vote={{ ...vote, id: "demo-ended", action: "delete_hub", target: null, state: "expired", decidedAt: at(-1), closesAt: at(-1) }} />
    </div>
  );
}

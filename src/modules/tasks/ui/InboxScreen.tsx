"use client";

import { Inbox } from "lucide-react";
import { useRef } from "react";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { OPEN } from "../queries";
import { TaskList } from "./TaskList";

/** /inbox: what was noted down in a hurry, until it gets a subject or a due date. */
export function InboxScreen() {
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <PageHeader title="Inbox" />
      <ScrollPanel ref={panel} label="Task trong Inbox" top={<p className="text-sm text-(--text-2)">Việc chưa có môn và chưa có hạn. Mở một việc để thêm môn hoặc hạn cho nó.</p>}>
        <TaskList filters={{ inbox: true, status: OPEN }} box={panel}
          empty={<EmptyState icon={<Inbox />} title="Inbox trống" description="Bấm nút dấu cộng ở bất kỳ màn hình nào để ghi nhanh một việc vào đây." />} />
      </ScrollPanel>
    </>
  );
}

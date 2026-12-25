"use client";

import { CircleAlert } from "lucide-react";
import { messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Skeleton } from "@/shared/ui/Skeleton";

/** What a part of the hub shows until its data is there. `what` is what is being loaded, such as "thành viên". */
export function QueryState({ what, error, retry }: { what: string; error: unknown; retry: () => unknown }) {
  if (error) return <EmptyState icon={<CircleAlert />} title={`Chưa tải được ${what}`} description={messageOf(error)} action={<Button onClick={() => void retry()}>Thử lại</Button>} />;
  return (
    <div role="status" aria-busy="true" aria-label={`Đang tải ${what}`} className="grid gap-5 py-2">
      {[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-3"><Skeleton className="size-[34px] rounded-full" /><div className="grid flex-1 gap-2"><Skeleton className="w-2/5" /><Skeleton className="w-1/4" /></div></div>)}
    </div>
  );
}

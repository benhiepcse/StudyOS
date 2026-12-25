import { CircleAlert } from "lucide-react";
import { messageOf } from "@/shared/http/problems";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Skeleton } from "@/shared/ui/Skeleton";

/** What stands in for something that is not here yet: why, or that it is on its way. `what` is its name in the middle of a sentence. */
export function LoadNote({ what, query }: { what: string; query: { error: unknown; refetch: () => unknown } }) {
  return query.error
    ? <EmptyState icon={<CircleAlert />} title={`Chưa tải được ${what}`} description={messageOf(query.error)} action={<Button onClick={() => void query.refetch()}>Thử lại</Button>} />
    : <div role="status" aria-busy="true" aria-label={`Đang tải ${what}`} className="grid gap-3 py-2"><Skeleton className="w-3/5" /><Skeleton className="w-2/5" /><Skeleton className="w-1/2" /></div>;
}

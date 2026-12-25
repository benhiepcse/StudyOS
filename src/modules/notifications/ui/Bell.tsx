"use client";

import { Close } from "@radix-ui/react-popover";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell as BellIcon } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { api } from "@/shared/http/client";
import { messageOf } from "@/shared/http/problems";
import { dayLabel, localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { keepFocus } from "@/shared/ui/keepFocus";
import { Popover } from "@/shared/ui/Popover";
import { usePerson } from "@/shared/ui/shell/Shell";
import { BAR_GAP } from "@/shared/ui/shell/TopBar";
import { NOTIFICATIONS, useNotifications } from "../queries";
import type { NotificationDTO } from "../service";
import { notificationText } from "../text";

/** The bell in the header: how many are unread, and the list. Sync loads it again when something new comes. */
export function Bell() {
  const list = useNotifications(), cache = useQueryClient();
  const read = useMutation({
    /** Without `ids`: all of them. */
    mutationFn: (ids?: string[]) => api("POST", "/notifications/read", { ids }),
    onSettled: () => cache.invalidateQueries({ queryKey: NOTIFICATIONS }),
  });
  const rows = useRef<HTMLUListElement>(null), back = () => keepFocus(rows.current);
  const unread = list.data?.pages[0].unread ?? 0;
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const problem = read.error ?? list.error;
  return (
    <Popover title="Thông báo" align="end" gap={BAR_GAP} className="w-[min(360px,calc(100vw-16px))]" trigger={
      <IconButton label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"} size="touch">
        <BellIcon aria-hidden />
        {unread > 0 && (
          <span aria-hidden data-badge className="absolute top-0.5 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] leading-none font-bold text-primary-foreground tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </IconButton>
    }>
      {problem && <p role="alert" className="text-sm font-medium text-(--glass-danger-ink)">{messageOf(problem)}</p>}
      {list.isPending && <p role="status" className="text-sm text-(--text-2)">Đang tải thông báo…</p>}
      {list.isError && !list.data && <div><Button onClick={() => void list.refetch()}>Thử lại</Button></div>}
      {list.data && !items.length && <p className="text-sm text-(--text-2)">Chưa có thông báo nào. Khi nhóm của bạn có người vào hoặc có biểu quyết, bạn sẽ thấy ở đây.</p>}
      {items.length > 0 && (
        <ul ref={rows} tabIndex={-1} className="-mx-2 grid gap-1 outline-none">
          {items.map((item) => <Item key={item.id} item={item} onRead={() => item.readAt ?? read.mutate([item.id], { onSuccess: back })} />)}
        </ul>
      )}
      {(unread > 0 || list.hasNextPage) && (
        <div className="flex flex-wrap gap-2">
          {unread > 0 && <Button loading={read.isPending} onClick={() => read.mutate(undefined, { onSuccess: back })}>Đánh dấu đã đọc hết</Button>}
          {list.hasNextPage && <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage().then(back)}>Xem cũ hơn</Button>}
        </div>
      )}
    </Popover>
  );
}

const ROW = "flex w-full gap-2.5 rounded-xl px-2 py-2 text-left text-sm pointer-coarse:min-h-11";

function Item({ item, onRead }: { item: NotificationDTO; onRead: () => void }) {
  const { timezone } = usePerson(), now = useNow();
  const { text, href } = notificationText(item, { timezone, now });
  const { date, time } = localParts(item.createdAt, timezone);
  const content = (
    <>
      <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${item.readAt ? "" : "bg-primary"}`} />
      <span className="min-w-0 flex-1">
        <span className={`block wrap-anywhere ${item.readAt ? "" : "font-semibold"}`}>{!item.readAt && <span className="sr-only">Chưa đọc: </span>}{text}</span>
        <time dateTime={item.createdAt} className="text-[13px] text-(--text-2)">{dayLabel(date, localParts(now, timezone).date)}, {time}</time>
      </span>
    </>
  );
  return (
    <li>
      {href ? <Close asChild><Link href={href} onClick={onRead} className={`${ROW} hover:bg-(--flat-chip)`}>{content}</Link></Close>
        : item.readAt ? <div className={ROW}>{content}</div>
        : <button type="button" onClick={onRead} className={`${ROW} hover:bg-(--flat-chip)`}>{content}</button>}
    </li>
  );
}

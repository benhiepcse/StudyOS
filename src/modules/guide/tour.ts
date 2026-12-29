"use client";

import { useSyncExternalStore } from "react";
import type { Article } from "./domain";
import { pageGuide } from "./pages";
import { findTarget } from "./targets";

/** Bài đang được chỉ, tới bước nào. Ở ngoài các trang, vì bài đi từ trang này sang trang khác. `name` là tên trang khi chỉ
    riêng một trang: `id` khi đó là địa chỉ của trang, và không ghi lại tiến độ. */
export interface Tour { article: Pick<Article, "id" | "tour" | "version">; step: number; name?: string }
let tour: Tour | null = null;
const listeners = new Set<() => void>();
export function setTour(next: Tour | null) {
  tour = next;
  listeners.forEach((tell) => tell());
}
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useTour = () => useSyncExternalStore(subscribe, () => tour, () => null);

/** Chỉ cách dùng trang đang mở: những phần đang có trên đó. Trang còn tải thì chờ một chút, để không bỏ sót phần nào. */
export function showPage() {
  const { pathname: id, search } = window.location, guide = pageGuide(id, new URLSearchParams(search).get("tab")), since = performance.now();
  if (!guide) return;
  const start = () => {
    if (window.location.pathname !== id || tour) return;
    if (document.querySelector("main [role=status][aria-busy=true]") && performance.now() - since < 3000) return void setTimeout(start, 100);
    const steps = guide.steps.filter(({ target }) => findTarget(target));
    if (steps.length) setTour({ article: { id, tour: steps }, step: 0, name: guide.name });
  };
  start();
}

/** Trang vừa đứng trước khi mở Hướng dẫn, để gợi ý bài về nó. */
let last: string | null = null;
export const rememberPage = (path: string) => { if (!path.startsWith("/guide")) last = path; };
export const lastPage = () => last;

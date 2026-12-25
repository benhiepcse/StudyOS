import { mayLeave } from "@/shared/http/useLeaveGuard";

/** Changes parts of the address of the hub page; null takes one away. The page keeps its place, and useSearchParams follows. */
export function setAddress(changes: Record<string, string | null>, how: "push" | "replace" = "replace") {
  const next = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(changes)) if (value === null) next.delete(name); else next.set(name, value);
  // Everything but the open task belongs to the board, or to the calendar while that is open.
  if (!("task" in changes) && !("tab" in changes) && next.get("tab") !== "calendar") next.set("tab", "board");
  // `panel`: the entry before this one is the same page without the panel. Next adds its own data to the state.
  const state = { panel: how === "push" || window.history.state?.panel === true };
  window.history[`${how}State`](state, "", next.size ? `?${next}` : window.location.pathname);
}

/** Opens a task beside the page. Back closes it, however many were looked at in between. */
export function openTask(id: string) {
  const open = new URLSearchParams(window.location.search).get("task");
  if (open === id || !mayLeave()) return;
  setAddress({ task: id }, open ? "replace" : "push");
}
export function closeTask(asked = true) {
  if (asked && !mayLeave()) return;
  if (window.history.state?.panel) window.history.back();
  else setAddress({ task: null });
}

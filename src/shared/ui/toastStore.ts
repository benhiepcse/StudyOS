export interface ToastOptions {
  title: string;
  description?: string;
  /** Adds an icon in the colour of the status. */
  tone?: "success" | "error";
  action?: { label: string; onClick: () => void };
}
export interface ToastItem extends ToastOptions { id: number; open: boolean }

const MAX = 3;
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const update = (next: ToastItem[]) => { items = next; listeners.forEach((l) => l()); };

export const toastItems = () => items;
export const subscribeToasts = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** When the stack is full the least important toast goes, the oldest of them first. */
const importance = (t: ToastItem) => (!t.open ? 0 : t.action ? 3 : t.tone === "error" ? 2 : 1);

/** An Escape that a toast has left to the dialog or popover that holds the focus. Radix gives the key to the newest layer
    only, which is the toast when it came later. */
let leftEscape: Event | null = null;
export const leaveEscape = (event: Event) => { event.preventDefault(); leftEscape = event; };
/** For the onKeyDown of a panel: closes it with such an Escape, once, so not the panel around it as well. */
export const takeEscape = (close: () => void) => ({ nativeEvent }: { nativeEvent: Event }) => {
  if (nativeEvent !== leftEscape) return;
  leftEscape = null;
  close();
};

/** Shows a message in the corner of the screen. Can be called from anywhere; <Toaster> draws it. */
export function toast(options: ToastOptions): void {
  const kept = [...items];
  while (kept.length >= MAX) {
    const least = Math.min(...kept.map(importance));
    kept.splice(kept.findIndex((t) => importance(t) === least), 1);
  }
  update([...kept, { ...options, id: nextId++, open: true }]);
}
/** Starts the exit animation; removeToast follows when it is over. */
export const closeToast = (id: number) => update(items.map((t) => (t.id === id ? { ...t, open: false } : t)));
/** Before a sheet with buttons of its own at the bottom: what has been said by then is read, and would lie over them. Errors stay. */
export const clearToasts = () => update(items.filter(({ tone }) => tone === "error"));
export const removeToast = (id: number) => update(items.filter((t) => t.id !== id));

import { BookOpen, CalendarCheck, CalendarDays, CalendarRange, ChartColumn, CircleQuestionMark, GraduationCap, LayoutDashboard, ListTodo, type LucideIcon, NotebookPen, Route, Settings, Target, Timer, Users } from "lucide-react";

/** The parts of the app, in the order of the top bar. A part with more than one screen shows them in a row of its own. */
export const GROUPS = [
  { key: "overview", label: "Tổng quan" }, { key: "planner", label: "Kế hoạch" }, { key: "academics", label: "Học tập" }, { key: "hub", label: "Hub" },
] as const;
export type GroupKey = (typeof GROUPS)[number]["key"];

export interface NavItem {
  href: string;
  label: string;
  /** Another word that search finds it by. */
  also?: string;
  icon: LucideIcon;
  /** The part of the app it belongs to. Without one it is under the three dots of the top bar. */
  group?: GroupKey;
  /** Keeps its own tab on a phone when there are more than five screens; the others are then under "Thêm". At most four. */
  tab?: boolean;
}

/** The screens of the app, in the order of the menu. Only screens that exist: a new one adds its entry here. */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", group: "overview", icon: LayoutDashboard },
  { href: "/today", label: "Hôm nay", group: "planner", icon: CalendarCheck, tab: true },
  { href: "/calendar", label: "Lịch", group: "planner", icon: CalendarDays, tab: true },
  { href: "/week", label: "Tuần", group: "planner", icon: CalendarRange },
  { href: "/tasks", label: "Task", group: "planner", icon: ListTodo, tab: true },
  { href: "/notes", label: "Ghi chú", also: "Inbox Notes", group: "planner", icon: NotebookPen },
  { href: "/subjects", label: "Môn học", also: "Điểm Bảng điểm Dự đoán điểm", group: "academics", icon: BookOpen },
  { href: "/study-plans", label: "Kế hoạch học", also: "Ôn thi Lộ trình Study Plan", group: "academics", icon: Route },
  { href: "/exams", label: "Lịch thi", also: "Kỳ thi", group: "academics", icon: GraduationCap },
  { href: "/goals", label: "Mục tiêu", also: "Study Goal", group: "academics", icon: Target },
  { href: "/hubs", label: "Hub", also: "Nhóm", group: "hub", icon: Users, tab: true },
  { href: "/focus", label: "Timer", also: "Học Đồng hồ Focus Pomodoro", icon: Timer },
  { href: "/insights", label: "Thống kê", also: "Báo cáo giờ học Insights", icon: ChartColumn },
  { href: "/guide", label: "Hướng dẫn", also: "Trợ giúp Cách dùng Help Study Guide", icon: CircleQuestionMark },
];

/** In the menu of the account, not among the screens. */
export const SETTINGS: NavItem = { href: "/settings", label: "Cài đặt", icon: Settings };

/** The entry that a page belongs to: itself, or the closest one above it. -1 when there is none. */
export function currentIndex(items: NavItem[], path: string): number {
  let best = -1;
  items.forEach(({ href }, i) => {
    if ((path === href || path.startsWith(`${href}/`)) && href.length > (items[best]?.href.length ?? 0)) best = i;
  });
  return best;
}

/** The screens of a part of the app. */
export const screensOf = (items: NavItem[], group: GroupKey | undefined) => items.filter((item) => item.group === group);

/** What the tab bar shows: every screen while they fit, or else the ones with `tab`, and the rest under "Thêm". */
export function tabsOf(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= 5) return { tabs: items, more: [] };
  const tabs = items.filter((item) => item.tab).slice(0, 4);
  return { tabs, more: items.filter((item) => !tabs.includes(item)) };
}

/** How the next page comes in: from the side where its screen is in the menu, or into and out of a page of the same screen.
    A page outside the menu, like Settings, is at the right end. */
export function pageMove(items: NavItem[], from: string, to: string): "page-right" | "page-left" | "page-in" | "page-back" {
  const place = (path: string) => { const i = currentIndex(items, path); return i < 0 ? items.length : i; };
  if (place(from) !== place(to)) return place(to) > place(from) ? "page-right" : "page-left";
  return to.split("/").length < from.split("/").length ? "page-back" : "page-in";
}

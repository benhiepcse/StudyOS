import { Award, BookOpen, CalendarCheck, CalendarDays, CalendarRange, GraduationCap, Inbox, LayoutDashboard, ListTodo, type LucideIcon, Settings, Target, Users } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** Another word that search finds it by. */
  also?: string;
  icon: LucideIcon;
  /** In the top bar it is under "Thêm": always, or below this width in px. shell.css has the same two widths. */
  more?: true | 1180 | 900;
  /** Keeps its own tab on a phone when there are more than five screens; the others are then under "Thêm". At most four. */
  tab?: boolean;
}

/** The screens of the app, in the order of the menu. Only screens that exist: a new one adds its entry here. */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/today", label: "Hôm nay", icon: CalendarCheck, tab: true },
  { href: "/calendar", label: "Lịch", icon: CalendarDays, tab: true },
  { href: "/tasks", label: "Task", icon: ListTodo, tab: true },
  { href: "/subjects", label: "Môn học", icon: BookOpen, more: 900 },
  { href: "/hubs", label: "Hub", also: "Nhóm", icon: Users, more: 900, tab: true },
  { href: "/week", label: "Tuần", icon: CalendarRange, more: 1180 },
  { href: "/inbox", label: "Inbox", icon: Inbox, more: true },
  { href: "/exams", label: "Lịch thi", also: "Kỳ thi", icon: GraduationCap, more: true },
  { href: "/grades", label: "Điểm", also: "Dự đoán điểm Prediction", icon: Award, more: true },
  { href: "/goals", label: "Mục tiêu", also: "Study Goal", icon: Target, more: true },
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

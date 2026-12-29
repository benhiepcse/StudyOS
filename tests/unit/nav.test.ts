import { CalendarCheck } from "lucide-react";
import { expect, test } from "vitest";
import { currentIndex, GROUPS, NAV, type NavItem, SETTINGS, screensOf, tabsOf, pageMove } from "@/shared/ui/nav";

const item = (href: string, tab?: boolean): NavItem => ({ href, label: href, icon: CalendarCheck, tab });

test("a page belongs to the closest entry above it", () => {
  const items = [item("/tasks"), item("/tasks/done"), item("/today")];
  expect(currentIndex(items, "/today")).toBe(2);
  expect(currentIndex(items, "/tasks/42")).toBe(0);
  expect(currentIndex(items, "/tasks/done/7")).toBe(1);
  expect(currentIndex(items, "/tasks-old")).toBe(-1);
  expect(currentIndex(items, "/other")).toBe(-1);
});

test("the tab bar shows every screen up to five, then the marked ones and the rest under Thêm", () => {
  const five = ["/a", "/b", "/c", "/d", "/e"].map((href) => item(href));
  expect(tabsOf(five)).toEqual({ tabs: five, more: [] });
  const six = [item("/a", true), item("/b"), item("/c", true), item("/d"), item("/e", true), item("/f", true)];
  expect(tabsOf(six).tabs.map((i) => i.href)).toEqual(["/a", "/c", "/e", "/f"]);
  expect(tabsOf(six).more.map((i) => i.href)).toEqual(["/b", "/d"]);
});

test("the top bar has the four parts that the owner asked for, and the phone keeps its tabs", () => {
  expect(GROUPS.map(({ key, label }) => [label, screensOf(NAV, key).map((i) => i.label)])).toEqual([
    ["Tổng quan", ["Tổng quan"]], ["Kế hoạch", ["Hôm nay", "Lịch", "Tuần", "Task", "Ghi chú"]],
    ["Học tập", ["Môn học", "Kế hoạch học", "Lịch thi", "Mục tiêu"]], ["Hub", ["Hub"]],
  ]);
  expect(screensOf(NAV, undefined).map((i) => i.label)).toEqual(["Timer", "Thống kê", "Hướng dẫn"]);
  expect(tabsOf(NAV).tabs.map((i) => i.label)).toEqual(["Hôm nay", "Lịch", "Task", "Hub"]);
  expect(new Set([...NAV, SETTINGS].map((i) => i.href)).size).toBe(NAV.length + 1);
});

test.each([
  ["/today", "/tasks", "page-right"], ["/tasks", "/today", "page-left"], ["/tasks/1", "/dashboard", "page-left"],
  ["/subjects", "/subjects/1", "page-in"], ["/subjects/1", "/subjects/2", "page-in"], ["/subjects/1", "/subjects", "page-back"],
  ["/goals", "/settings", "page-right"], ["/settings", "/goals", "page-left"],
])("from %s to %s the page comes in as %s", (from, to, move) => {
  expect(pageMove(NAV, from, to)).toBe(move);
});

import { CalendarCheck } from "lucide-react";
import { expect, test } from "vitest";
import { currentIndex, NAV, type NavItem, SETTINGS, tabsOf, pageMove } from "@/shared/ui/nav";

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

test("the menus have the screens that the owner asked for, in that order", () => {
  expect(NAV.filter((i) => i.more !== true).map((i) => i.label)).toEqual(["Tổng quan", "Hôm nay", "Lịch", "Task", "Môn học", "Hub", "Tuần"]);
  expect(NAV.filter((i) => i.more).map((i) => [i.label, i.more])).toEqual([["Môn học", 900], ["Hub", 900], ["Tuần", 1180], ["Inbox", true], ["Lịch thi", true], ["Điểm", true], ["Mục tiêu", true]]);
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

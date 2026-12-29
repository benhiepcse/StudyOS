import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ARTICLES } from "@/modules/guide/definitions";
import { articleOf, articlesFor, GROUPS, INTRO, search } from "@/modules/guide/domain";
import { moreOf, PAGE_GUIDES, pageGuide } from "@/modules/guide/pages";
import { selectorOf } from "@/modules/guide/targets";

const source = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx")).map((file) => readFileSync(`src/${file}`, "utf8")).join("\n");

describe("các bài hướng dẫn", () => {
  it("mỗi bài có mã riêng, một nhóm có thật và một trang có thật", () => {
    expect(new Set(ARTICLES.map(({ id }) => id)).size).toBe(ARTICLES.length);
    for (const { id, group, page, steps } of ARTICLES) {
      expect(id).toMatch(/^[a-z-]{1,60}$/);
      expect(GROUPS.map((one) => one.id)).toContain(group);
      expect(existsSync(`src/app/(app)${page}/page.tsx`), page).toBe(true);
      expect(steps.length).toBeGreaterThan(2);
      for (const { title, how, see = "", stuck = "" } of steps) {
        for (const text of [how, see, stuck]) expect(text.split("**").length % 2, text).toBe(1); // ** đi theo cặp
        expect(title).not.toContain("**");
        expect(how.length, `${id}: ${title} giải thích quá ngắn`).toBeGreaterThan(50);
      }
    }
    expect(articleOf(INTRO)?.tour).toHaveLength(5);
  });

  it("mọi chỗ được chỉ có trong mã nguồn", () => {
    for (const { tour = [] } of ARTICLES) for (const { target } of tour) {
      const id = target && /^\[data-guide-id="(.+)"\]$/.exec(selectorOf(target))?.[1];
      if (id) expect(source, id).toContain(`data-guide-id="${id}"`);
    }
  });

  it("bài của từng trang chỉ vào trang và phần có thật", () => {
    for (const { path, steps } of PAGE_GUIDES) {
      expect(existsSync(`src/app/(app)${path.replace("*", "[id]")}/page.tsx`), path).toBe(true);
      expect(new Set(steps.map(({ target }) => target)).size, path).toBe(steps.length);
      for (const { target } of steps) for (const [, word] of selectorOf(target).matchAll(/"(.+?)"/g)) expect(source, `${path} ${word}`).toContain(word!.replace(/^group-(todo|review)$/, "group-"));
    }
  });

  it("bước nào cũng nói rõ cách dùng, không chỉ tên của phần đó", () => {
    for (const { path, steps } of PAGE_GUIDES) for (const { title, more } of steps) expect(more?.length, `${path} ${title}`).toBeGreaterThan(1);
    for (const { id, page, tour = [] } of ARTICLES) {
      let at = page;
      for (const step of tour) {
        at = step.page ?? at;
        expect((step.more ?? moreOf(at, step.target))?.length, `${id}: ${step.title}`).toBeGreaterThan(0);
      }
    }
  });

  it("chọn đúng bài cho trang và tab đang mở", () => {
    const name = (path: string, tab: string | null = null) => pageGuide(path, tab)?.name;
    expect(name("/notes")).toBe("Ghi chú");
    expect(name("/study-plans/new")).toBe("Tạo kế hoạch");
    expect(name("/study-plans/12")).toBe("Trang kế hoạch");
    expect(name("/hubs/12")).toBe("Tổng quan nhóm");
    expect(name("/hubs/12", "board")).toBe("Board");
    expect(name("/hubs/12", "overview")).toBe("Tổng quan nhóm");
    expect(name("/guide")).toBeUndefined();
    expect(name("/guide/lich")).toBeUndefined();
    expect(name("/tasks/12/34")).toBeUndefined();
  });

  it("bài nào cũng có ảnh sáng và tối, mỗi ảnh dưới 150 KB", () => {
    for (const { id, shot } of ARTICLES) if (shot !== false) for (const theme of ["light", "dark"])
      expect(statSync(`public/guide/${id}-${theme}.webp`).size, id).toBeLessThan(150_000);
  });
});

describe("tìm bài", () => {
  const first = (typed: string) => search(typed)[0]?.id;
  it("không cần dấu, hiểu từ khác, và tên bài đứng trước", () => {
    expect(first("diem")).toBe("diem");
    expect(first("Pomodoro")).toBe("timer");
    expect(first("quen mat khau")).toBe("mat-khau");
    expect(first("deadline")).toBe("task");
    expect(search("quạt trần máy giặt")).toEqual([]);
    expect(search("  ")).toEqual(ARTICLES);
  });
  it("gợi ý bài theo trang đang đứng", () => {
    expect(articlesFor("/subjects/123").map(({ id }) => id)).toEqual(["thoi-khoa-bieu", "mon-hoc", "diem"]);
    expect(articlesFor("/hubs-khac")).toEqual([]);
  });
});

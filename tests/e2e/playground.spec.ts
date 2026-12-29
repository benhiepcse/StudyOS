import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const consoleErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/ui-playground");
  await expect(page.locator("defs filter").first()).toBeAttached();
});
test.afterEach(({ page }) => expect(consoleErrors.get(page)).toEqual([]));

const button = (page: Page | Locator, name: string) => page.getByRole("button", { name, exact: true });
/** Every overlay: the control that opens it, and what it opens. */
const OVERLAYS: { name: string; opener: (page: Page) => Locator; panel: (page: Page) => Locator }[] = [
  { name: "dialog", opener: (p) => button(p, "Thêm task").last(), panel: (p) => p.getByRole("dialog", { name: "Thêm task" }) },
  { name: "confirmation", opener: (p) => button(p, "Xóa task").last(), panel: (p) => p.getByRole("dialog", { name: "Xóa task này?" }) },
  { name: "sheet", opener: (p) => button(p, "Thêm môn học"), panel: (p) => p.getByRole("dialog", { name: "Thêm môn học" }) },
  { name: "menu", opener: (p) => button(p, "Tùy chọn task"), panel: (p) => p.getByRole("menu") },
  { name: "popover", opener: (p) => button(p, "Bộ lọc"), panel: (p) => p.getByRole("dialog", { name: "Lọc task" }) },
  { name: "select", opener: (p) => p.getByRole("combobox", { name: "Phòng học" }), panel: (p) => p.getByRole("listbox") },
];
const settled = (panel: Locator) => panel.evaluate((el) =>
  Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.effect!.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));

for (const theme of ["light", "dark"] as const) {
  test(`axe finds nothing serious, ${theme}, with every overlay open in turn`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: theme });
    const problems: string[] = [];
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).exclude("nextjs-portal").analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      problems.push(...bad.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`));
    };
    await check("page");
    for (const { name, opener, panel } of OVERLAYS) {
      await opener(page).click();
      await settled(panel(page));
      await check(name);
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
    }
    await button(page, "Đã lưu").click();
    await settled(page.locator(".toast"));
    await check("toast");
    expect(problems).toEqual([]);
  });
}

test("Tab reaches every control, and each one shows its focus", async ({ page }) => {
  const missed = await page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>("main :is(button, input, a[href], select)")]
      .filter((el) => !el.matches(":disabled, [aria-hidden=true], [type=hidden]") && el.checkVisibility());
    // A radio group is one stop: its chosen option.
    const stops = controls.filter((el) => el.getAttribute("role") !== "radio" || el.getAttribute("aria-checked") === "true");
    stops.forEach((el) => { el.dataset.stop = ""; });
    return stops.length;
  });
  expect(missed).toBeGreaterThan(40);
  await page.locator("h1").click();
  for (let i = 0; i < missed + 3; i++) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (!el.matches("[data-stop]")) return "none needed";
      delete el.dataset.stop;
      const host = el.matches("input:not([type=range])") ? el.parentElement! : el;
      return getComputedStyle(host).outlineStyle === "solid" ? "none needed" : `no ring: ${el.outerHTML.slice(0, 120)}`;
    });
    expect(ring).toBe("none needed");
  }
  expect(await page.locator("[data-stop]").evaluateAll((els) => els.map((el) => el.outerHTML.slice(0, 120)))).toEqual([]);
});

for (const width of [1280, 390]) for (const { name, opener, panel } of OVERLAYS) {
  test(`Escape closes the ${name} and gives the focus back, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await opener(page).focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeVisible();
    await expect.poll(() => panel(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
  });
}

test("a dialog starts on its first field, a question on its safe answer", async ({ page }) => {
  await button(page, "Thêm task").last().click();
  await expect(page.getByLabel("Tên task")).toBeFocused();
  await page.keyboard.press("Escape");
  await button(page, "Xóa task").last().click();
  await expect(button(page, "Hủy")).toBeFocused();
});

test("the focus returns to a button that the browser does not focus on a mouse press, as in Safari", async ({ page }) => {
  // Safari does not focus the button, and takes the focus away from whatever had it.
  await page.evaluate(() => document.addEventListener("mousedown", (e) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
  }, true));
  for (const name of ["dialog", "confirmation", "sheet"]) {
    const { opener, panel } = OVERLAYS.find((o) => o.name === name)!;
    await opener(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(opener(page), name).toBeFocused();
  }
  // A later opening by keyboard goes back to its own button, not to the one that was pressed last.
  await button(page, "Xóa task").last().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(button(page, "Xóa task").last()).toBeFocused();
});

test("a dialog opened by code after a mouse press gives the focus back to where it was, not to the pressed button", async ({ page }) => {
  await button(page, "Đã lưu").click();
  const course = page.getByLabel("Tên môn", { exact: true });
  await course.evaluate((el) => el.focus());
  await button(page, "Xóa task").last().evaluate((el) => (el as HTMLElement).click()); // no pointer, no focus
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(course).toBeFocused();
});

for (const name of ["dialog", "popover"]) {
  test(`Escape in a select inside the ${name} closes only the list`, async ({ page }) => {
    const { opener, panel } = OVERLAYS.find((o) => o.name === name)!;
    await opener(page).click();
    const course = panel(page).getByRole("combobox", { name: "Môn học" });
    await course.click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    await expect(course).toBeFocused();
    await course.click(); // the panel around the list can still be used
    await page.getByRole("option", { name: "Vật lý đại cương" }).click();
    await expect(course).toContainText("Vật lý đại cương");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
  });
}

test("a dialog opened from a menu gives the focus back to the menu's button", async ({ page }) => {
  await button(page, "Tùy chọn task").click();
  await page.getByRole("menuitem", { name: "Xóa" }).click();
  await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(page, "Tùy chọn task")).toBeFocused();
});

test("when the row that opened a question is deleted, the focus goes to the page and not to nothing", async ({ page }) => {
  await button(page, "Tùy chọn task").click();
  await page.getByRole("menuitem", { name: "Xóa" }).click();
  const question = page.getByRole("dialog", { name: "Xóa task này?" });
  await expect(question).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.locator("[aria-label='Tùy chọn task']").evaluate((el) => el.remove());
  await question.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
  await expect(page.locator("main")).toHaveCSS("outline-style", "none");

  // The sheet names an element of its own for this: the card with its button.
  await button(page, "Thêm môn học").click();
  await expect(page.getByRole("dialog", { name: "Thêm môn học" })).toBeVisible();
  await page.locator("main button", { hasText: "Thêm môn học" }).evaluate((el) => el.remove());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("section.glass").filter({ hasText: "Hộp thoại và sheet" })).toBeFocused();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`a dialog opened from a popover or a menu gives the focus back to its button, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const question = page.getByRole("dialog", { name: "Xóa task này?" });
    // A button in the popover that opens the question and closes the popover.
    await button(page, "Bộ lọc").click();
    await button(page, "Xong").evaluate((el) => el.addEventListener("click", () => {
      [...document.querySelectorAll("button")].filter((b) => b.textContent === "Xóa task").at(-1)!.click();
    }));
    await button(page, "Xong").click();
    await expect(question).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Lọc task" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(button(page, "Bộ lọc")).toBeFocused();

    await button(page, "Tùy chọn task").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Sửa" })).toBeFocused();
    await page.keyboard.press("End");
    await expect(page.getByRole("menuitem", { name: "Xóa" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(question).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(button(page, "Tùy chọn task")).toBeFocused();
  });
}

test("a dialog on a dialog gives the focus back to the pressed button when the browser focused the panel, as in Safari", async ({ page }) => {
  await button(page, "Thêm task").last().click();
  const first = page.getByRole("dialog", { name: "Thêm task" });
  await page.evaluate(() => document.addEventListener("mousedown", (e) => {
    e.preventDefault();
    (e.target as Element).closest<HTMLElement>("[tabindex='-1']")?.focus();
  }, true));
  const remind = first.getByRole("checkbox");
  await remind.evaluate((el) => el.addEventListener("click", () => {
    [...document.querySelectorAll("button")].filter((b) => b.textContent === "Xóa task").at(-1)!.click();
  }));
  await remind.click();
  await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toHaveCount(0);
  await expect(first).toBeVisible();
  await expect(remind).toBeFocused();

  // Gone by the time the question closes: the focus stays in the dialog below, not on the page behind it.
  await remind.click();
  await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toBeVisible();
  await page.locator("#add-task [role=checkbox]").evaluate((el) => el.remove());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toHaveCount(0);
  await expect(first).toBeFocused();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) test.describe(`two dialogs, motion: ${reducedMotion}`, () => {
  const dialog = (page: Page, title: string) => page.locator("[role=dialog]").filter({ has: page.locator("h2", { hasText: title }) });
  const inside = (panel: Locator, text: string) => panel.locator("button", { hasText: new RegExp(`^${text}$`) });
  const pageButton = (page: Page, text: string) => page.locator("main button", { hasText: text }).last();
  /** A press on `control` presses all of `targets` instead, in one go: React then handles them in one update. */
  const pressing = async (control: Locator, targets: Locator[]) => {
    const handles = await Promise.all(targets.map((target) => target.elementHandle()));
    await control.evaluate((el, all) => el.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      e.stopImmediatePropagation();
      all.forEach((target) => (target as HTMLElement).click());
    }), handles);
  };
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion }));

  test("a button in the second that closes both gives the focus back to what opened the first", async ({ page }) => {
    const opener = pageButton(page, "Thêm task"), first = dialog(page, "Thêm task"), second = dialog(page, "Xóa task này?");
    await opener.click();
    await pressing(first.getByRole("checkbox"), [pageButton(page, "Xóa task")]);
    await first.getByRole("checkbox").click();
    await expect(second).toBeVisible();
    await pressing(inside(second, "Xóa"), [inside(first, "Hủy"), inside(second, "Hủy")]);
    await inside(second, "Xóa").click();
    await expect(page.locator("[role=dialog]")).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("a button in the first that closes it and opens the second does so too", async ({ page }) => {
    const opener = pageButton(page, "Thêm task"), first = dialog(page, "Thêm task"), second = dialog(page, "Xóa task này?");
    await opener.click();
    await pressing(inside(first, "Lưu task"), [inside(first, "Hủy"), pageButton(page, "Xóa task")]);
    await inside(first, "Lưu task").click();
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(second).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("when the opener of the first is gone too, its returnFocus counts", async ({ page }) => {
    const opener = pageButton(page, "Thêm môn học"), first = dialog(page, "Thêm môn học"), second = dialog(page, "Xóa task này?");
    await opener.click();
    await pressing(inside(first, "Thêm môn"), [inside(first, "Hủy"), pageButton(page, "Xóa task")]);
    await inside(first, "Thêm môn").click();
    await expect(first).toHaveCount(0);
    await opener.evaluate((el) => el.remove());
    await page.keyboard.press("Escape");
    await expect(second).toHaveCount(0);
    await expect(page.locator("section.glass").filter({ hasText: "Hộp thoại và sheet" })).toBeFocused();
  });
});

test("undo on a toast works over an open dialog, which keeps what was typed", async ({ page }) => {
  await button(page, "Có nút hoàn tác").click();
  await button(page, "Đã lưu").click();
  await button(page, "Thêm task").last().click();
  const name = page.getByLabel("Tên task");
  await name.pressSequentially("Ôn chương");
  await settled(page.locator(".toast").last());
  // The gap between two toasts is not the dimmed page either.
  const [top, bottom] = await page.locator(".toast").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  await page.mouse.click(top!.x + 100, (top!.bottom + bottom!.top) / 2);
  await page.getByText("Hoàn tác", { exact: true }).click();
  await expect(page.locator(".toast").last()).toContainText("Đã khôi phục task");
  await page.waitForTimeout(300);
  await expect(name).toBeFocused();
  await page.keyboard.press("F8"); // toasts wait until the dialog is closed; the text cursor stays where it is
  await page.keyboard.type(" 5");
  await expect(name).toHaveValue("Ôn chương 5");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("F8");
  await expect.poll(() => page.evaluate(() => document.activeElement!.closest("[role=region]") !== null)).toBe(true);
});

for (const name of ["dialog", "popover"]) {
  test(`Escape closes the ${name} that has the focus, not a newer toast`, async ({ page }) => {
    const { opener, panel } = OVERLAYS.find((o) => o.name === name)!;
    await opener(page).click();
    await expect(panel(page)).toBeVisible();
    await page.locator("button", { hasText: /^Đã lưu$/ }).evaluate((el) => (el as HTMLElement).click());
    await expect(page.locator(".toast")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator(".toast[data-state=open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".toast")).toHaveCount(0);
  });
}

test("a toast with an error stays longer than a plain one", async ({ page }) => {
  await button(page, "Báo lỗi").click();
  await button(page, "Đã lưu").click();
  await page.mouse.move(0, 0);
  await expect(page.locator(".toast")).toHaveCount(1, { timeout: 9_000 });
  await expect(page.locator(".toast")).toContainText("Chưa lưu được");
  await page.waitForTimeout(2_000);
  await expect(page.locator(".toast[data-state=open]")).toHaveCount(1);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`with forced colours, ${colorScheme}, states and edges can still be seen`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme, reducedMotion: "reduce" });
    /** The share of an element's pixels in each system colour, and whether a line runs along the middle of its left edge. */
    const look = async (target: Locator) => {
      const png = (await target.screenshot()).toString("base64");
      return page.evaluate(async (data) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const { width, height } = bitmap, ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.forcedColorAdjust = "none";
        const rgb = (name: string) => {
          probe.style.color = name;
          ctx.fillStyle = getComputedStyle(probe).color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        };
        const colours = { chosen: rgb("Highlight"), page: rgb("Canvas") };
        probe.remove();
        ctx.drawImage(bitmap, 0, 0);
        const px = ctx.getImageData(0, 0, width, height).data;
        const far = (i: number, c: number[]) => Math.max(...c.map((v, k) => Math.abs(px[i + k]! - v)));
        let chosen = 0, edge = 0;
        for (let i = 0; i < px.length; i += 4) if (far(i, colours.chosen) < 24) chosen++;
        for (let x = 0; x < 4; x++) edge = Math.max(edge, far((Math.floor(height / 2) * width + x) * 4, colours.page));
        return { chosen: chosen / (width * height), edge: edge > 80 };
      }, png);
    };
    const on = async (target: Locator, least = 0.3) => {
      const seen = await look(target);
      expect(seen.chosen, `${target}`).toBeGreaterThan(least);
      expect(seen.edge, `${target}`).toBe(true);
    };
    const off = async (target: Locator) => expect(await look(target), `${target}`).toEqual({ chosen: 0, edge: true });

    await on(page.getByRole("switch", { name: "Nhắc trước hạn nộp" }));
    await off(page.getByRole("switch", { name: "Nhắc giờ vào lớp" }));
    await on(page.getByRole("checkbox", { name: "Chương 5: Tích phân bội" }));
    await on(page.getByRole("checkbox", { name: "Tất cả các chương" })); // the dash
    await off(page.getByRole("checkbox", { name: "Chương 6: Tích phân đường" }));
    expect((await look(page.getByRole("radio", { name: "Tuần" }))).chosen).toBeGreaterThan(0.5);
    expect((await look(page.getByRole("radio", { name: "Ngày" }))).chosen).toBe(0);
    const star = button(page, "Đánh dấu quan trọng");
    await on(star);
    await star.click();
    await page.mouse.move(0, 0);
    await star.blur();
    await off(star);
    await on(page.getByRole("progressbar").first(), 0.1);
    await on(page.getByRole("slider", { name: "Khúc xạ" }), 0.05);
    // A glass and a solid button, both of them disabled, a flat button, a card and a dialog.
    for (const target of [button(page, "Xóa môn"), button(page, "Thêm task").first(), button(page, "Nộp bài"), button(page, "Sửa").last(), button(page, "Đặt lại"), page.getByTestId("last-card")])
      await off(target);
    await button(page, "Thêm task").last().click();
    expect((await look(page.getByRole("dialog"))).edge).toBe(true);
    // The edge leaves the focus ring alone, on a chosen control too.
    const remind = page.getByRole("dialog").getByRole("checkbox");
    for (let i = 0; i < 12 && !(await remind.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(remind).toBeFocused();
    await expect(remind).toHaveCSS("outline", /^2px solid/);
    expect(await remind.evaluate((el) => {
      const text = getComputedStyle(document.body).color;
      return getComputedStyle(el).outlineColor === text;
    })).toBe(true);
  });
}

test("menu and select work with the arrow keys", async ({ page }) => {
  await button(page, "Tùy chọn task").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Sửa" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Nhân bản" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Xóa" })).toBeFocused();
  await page.keyboard.press("ArrowUp"); // skips the disabled row
  await expect(page.getByRole("menuitemcheckbox", { name: "Hiện task đã xong" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  const course = page.getByRole("combobox", { name: "Môn học" });
  await course.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Cấu trúc dữ liệu" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Vật lý đại cương" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(course).toContainText("Vật lý đại cương");
});

test("a tooltip appears on keyboard focus and Escape hides it", async ({ page }) => {
  await button(page, "Sửa").first().focus();
  await page.keyboard.press("Shift+Tab");
  await button(page, "Rê chuột vào đây").focus();
  await expect(page.getByRole("tooltip")).toContainText("Thêm nhanh vào Inbox");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("every slider changes real components, and the reset button puts all of them back", async ({ page }) => {
  // A real glass button, a real frosted card and a real tinted card.
  const look = () => page.evaluate(() => {
    const read = (body: Element) => {
      const optic = body.querySelector(".glass__optic")!, style = getComputedStyle(optic);
      const filter = document.getElementById(style.getPropertyValue("--glass-filter").match(/#([\w-]+)/)?.[1] ?? "");
      return {
        bend: filter?.querySelector("feDisplacementMap")!.getAttribute("scale"),
        split: [...filter?.querySelectorAll("feDisplacementMap") ?? []].map((node) => node.getAttribute("scale")),
        blur: filter?.querySelector("feGaussianBlur")!.getAttribute("stdDeviation"),
        fill: style.backgroundColor,
        rim: getComputedStyle(body.querySelector(".glass__rim")!).boxShadow,
      };
    };
    const glass = [...document.querySelectorAll("button.glass--clear")].find((b) => b.textContent === "Sửa")!;
    const danger = [...document.querySelectorAll("button.glass--tinted")].find((b) => b.textContent === "Xóa môn")!;
    return { button: read(glass), card: read(document.querySelector("section.glass--frosted")!), danger: read(danger) };
  });
  await expect.poll(async () => (await look()).button.bend).toBe("14.4"); // 36 px high: 2 × 0.4 × 18
  const rest = await look();
  const slide = (name: string, value: string) => page.getByRole("slider", { name }).fill(value);

  await slide("Khúc xạ", "0.5");
  await expect.poll(async () => (await look()).button.bend).toBe("7.2");
  await slide("Độ mờ", "2");
  await expect.poll(async () => (await look()).card.blur).toBe("28");
  await slide("Độ đục", "2");
  await expect.poll(async () => (await look()).card.fill).toMatch(/0\.57\d+\)/);
  await slide("Hướng sáng", "135");
  await expect.poll(async () => (await look()).button.rim).toContain("-1.5px -1.5px 0px -0.5px inset");
  const before = await look();
  await slide("Sắc độ", "0.2");
  await expect.poll(async () => (await look()).danger.fill).not.toBe(before.danger.fill);
  expect((await look()).button.fill).toBe(before.button.fill); // only tinted glass has a tint
  await slide("Tán sắc", "2");
  await expect.poll(async () => (await look()).button.split.map(Number)).toEqual([7.2, 7.2 * 0.9, 7.2 * 1.1].map((n) => expect.closeTo(n, 5)));
  expect((await look()).card.split).toHaveLength(1); // large, frosted glass has no dispersion
  await expect(page.locator("output")).toHaveText(["50%", "200%", "200%", "135°", "20%", "200%"]);

  await button(page, "Đặt lại").click();
  await expect.poll(look).toEqual(rest);
});

test("the module switch changes the colour of tinted glass", async ({ page }) => {
  const tint = () => page.locator("[data-testid=tinted] > .glass__optic").evaluate((el) => getComputedStyle(el).backgroundColor);
  const before = await tint();
  await page.getByRole("combobox", { name: "Màu theo module" }).click();
  await page.getByRole("option", { name: "Kỳ thi" }).click();
  expect(await tint()).not.toBe(before);
});

for (const width of [360, 768, 1024, 1440]) {
  test(`${width} px: no sideways scrolling, at most 15 glass bodies on screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const { scroll, client, cut } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth,
      cut: [...document.querySelectorAll("main *")].filter((el) => el.checkVisibility() && !el.closest(".sr-only, [role=progressbar], .overflow-x-auto *") && // a strip of choices scrolls by itself
       
        el.getBoundingClientRect().right > innerWidth + 1).map((el) => el.outerHTML.slice(0, 100)),
    }));
    expect(scroll).toBe(client);
    expect(cut).toEqual([]);

    const most = await page.evaluate(() => {
      const bodies = [...document.querySelectorAll(".glass:not([data-flat])")];
      let most = { count: 0, at: 0 };
      for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight; y += 20) {
        scrollTo({ top: y, behavior: "instant" });
        const count = bodies.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.top < innerHeight && r.bottom > 0).length;
        if (count > most.count) most = { count, at: y };
      }
      return most;
    });
    expect(most.count, `at ${most.at} px`).toBeLessThanOrEqual(15);
  });
}

test("no glass lies in glass, except a travelling lens and the footer buttons of an overlay", async ({ page }) => {
  const nested = () => page.locator(".glass .glass:not(.segmented__lens)").evaluateAll((els) =>
    els.map((el) => el.textContent));
  expect(await nested()).toEqual([]);
  const allowed: Record<string, string[]> = { dialog: ["Hủy"], confirmation: ["Hủy"], sheet: ["Hủy"], popover: ["Xong"] };
  for (const { name, opener, panel } of OVERLAYS) {
    await opener(page).click();
    await expect(panel(page)).toBeVisible();
    expect(await nested(), name).toEqual(allowed[name] ?? []);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
  }
  // The same component is glass on the page and flat in a card, without being told.
  const isGlass = (label: string) => page.getByLabel(label, { exact: true }).evaluate((el) => el.parentElement!.classList.contains("glass"));
  expect(await isGlass("Tên môn")).toBe(true);
  expect(await isGlass("Email trường")).toBe(false);
});

for (const { name, opener } of OVERLAYS) {
  test(`the ${name} bends the page from its very first frame`, async ({ page }) => {
    await opener(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const w = window as unknown as { frames: boolean[] };
      w.frames = [];
      const look = () => {
        const optic = document.querySelector(".overlay > .glass__optic");
        if (optic) w.frames.push(getComputedStyle(optic).getPropertyValue("--glass-filter") !== "");
        if (w.frames.length < 5) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await opener(page).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { frames: boolean[] }).frames)).toEqual([true, true, true, true, true]);
  });
}

test("only the glass that is itself pressed reacts, not the glass around the control", async ({ page }) => {
  // No component puts a control in pressable glass today, so the test moves one in.
  await page.getByTestId("interactive").evaluate((el) => {
    const inner = document.createElement("button");
    inner.textContent = "Bên trong";
    el.append(inner);
  });
  const scale = (l: Locator) => l.evaluate((el) => getComputedStyle(el).scale);
  await page.getByText("Bên trong").hover();
  await page.mouse.down();
  await page.waitForTimeout(400);
  expect(await scale(page.getByTestId("interactive"))).toBe("none");
  await page.mouse.up();

  // An icon in a button is part of that button.
  const plus = button(page, "Thêm nhanh").first(); // the bar of the demo, further down, has one too
  await plus.locator("svg").hover();
  await page.mouse.down();
  await expect.poll(() => scale(plus)).toBe("1.06");
  await page.mouse.up();
});

test("a loading button keeps the focus and ignores presses", async ({ page }) => {
  const save = button(page, "Bấm để lưu");
  const { width } = (await save.boundingBox())!;
  await save.click();
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(save).toBeFocused();
  expect((await save.boundingBox())!.width).toBeCloseTo(width, 0);
  await expect(save).not.toHaveAttribute("aria-busy");
});

test("a switch can be pressed, dragged and toggled with the space bar", async ({ page }) => {
  const knob = page.getByRole("switch", { name: "Nhắc giờ vào lớp" });
  await knob.scrollIntoViewIfNeeded();
  const { x, y, height } = (await knob.boundingBox())!;
  const drag = async (from: number, to: number) => {
    await page.mouse.move(x + from, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + to, y + height / 2, { steps: 4 });
    await expect(knob.locator(".glass")).toHaveCount(1); // a clear lens while it is held
    await page.mouse.up();
    await expect(knob.locator(".glass")).toHaveCount(0);
  };
  await expect(knob).not.toBeChecked();
  await drag(14, 40);
  await expect(knob).toBeChecked();
  await drag(32, 28); // let go near the same side: nothing changes
  await expect(knob).toBeChecked();
  await drag(32, 4);
  await expect(knob).not.toBeChecked();
  await knob.click({ position: { x: 14, y: 13 } }); // on the knob itself
  await expect(knob).toBeChecked();
  await knob.click({ position: { x: 8, y: 13 } }); // on the track
  await expect(knob).not.toBeChecked();
  await knob.click();
  await expect(knob).toBeChecked();
  await knob.press("Space");
  await expect(knob).not.toBeChecked();
});

test("a short flick turns the switch, a short slow pull does not", async ({ page }) => {
  const knob = page.getByRole("switch", { name: "Nhắc giờ vào lớp" });
  await knob.scrollIntoViewIfNeeded();
  const { x, y } = (await knob.boundingBox())!;
  const pull = async (rest: number) => {
    await page.mouse.move(x + 14, y + 13);
    await page.mouse.down();
    await page.mouse.move(x + 21, y + 13, { steps: 3 }); // less than half of the way
    await page.waitForTimeout(rest);
    await page.mouse.up();
  };
  await pull(200);
  await expect(knob).not.toBeChecked();
  await pull(0);
  await expect(knob).toBeChecked();
});

test("after a drag of the switch its label still works", async ({ page }) => {
  const knob = page.getByRole("switch", { name: "Nhắc giờ vào lớp" });
  await knob.scrollIntoViewIfNeeded();
  const { x, y } = (await knob.boundingBox())!;
  const drag = async (toX: number, toY: number) => {
    await page.mouse.move(x + 14, y + 13);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 4 });
    await page.mouse.up();
  };
  await drag(x + 40, y + 13);
  await expect(knob).toBeChecked();
  await page.getByText("Nhắc giờ vào lớp").click();
  await expect(knob).not.toBeChecked();

  // A drag that the browser cancels (a scroll takes over) is followed by no click at all.
  await knob.dispatchEvent("pointerdown", { button: 0, pointerId: 1, clientX: x + 14, clientY: y + 13 });
  await knob.dispatchEvent("pointermove", { pointerId: 1, clientX: x + 24, clientY: y + 13 });
  await knob.dispatchEvent("pointercancel", { pointerId: 1 });
  await page.getByText("Nhắc giờ vào lớp").click();
  await expect(knob).toBeChecked();
});

test("the group checkbox shows a dash while only some are ticked", async ({ page }) => {
  const all = page.getByRole("checkbox", { name: "Tất cả các chương" });
  await expect(all).toHaveAttribute("aria-checked", "mixed");
  await page.getByText("Tất cả các chương").click(); // the label is part of the control
  await expect(all).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Chương 7: Chuỗi số" })).toBeChecked();
});

test("with a mouse too, a press above or below a tick box belongs to its own row", async ({ page }) => {
  const box = page.getByRole("checkbox", { name: "Chương 6: Tích phân đường" });
  await box.scrollIntoViewIfNeeded();
  const row = (await box.locator("..").boundingBox())!, { x, width } = (await box.boundingBox())!;
  for (const [y, on] of [[row.y + 1, true], [row.y + row.height - 1, false]] as const) {
    await page.mouse.click(x + width / 2, y);
    await expect(box).toBeChecked({ checked: on });
  }
});

test("a sheet on a phone is pulled down to close or flicked away; a short pull springs back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await button(page, "Thêm môn học").click();
  const sheet = page.getByRole("dialog", { name: "Thêm môn học" });
  await settled(sheet);
  const box = (await sheet.boundingBox())!;
  expect([box.x, 390 - box.x - box.width, Math.round(800 - box.y - box.height)]).toEqual([8, 8, 8]);
  /** `rest`: the finger stops before it lets go, so it throws nothing. */
  const pull = async (by: number, rest = true) => {
    await page.mouse.move(box.x + 80, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + 20 + by, { steps: 4 });
    if (rest) await page.waitForTimeout(150);
    await page.mouse.up();
  };
  await pull(40);
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(box.y, 0);
  await pull(160);
  await expect(sheet).toHaveCount(0);

  await button(page, "Thêm môn học").click();
  await settled(sheet);
  await pull(-200);
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBeCloseTo(box.y, 0);
  // A short flick is enough, and from then on the sheet only goes down.
  await page.evaluate(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    const look = () => { const el = document.querySelector(".sheet"); if (!el) return; seen.push(el.getBoundingClientRect().top); requestAnimationFrame(look); };
    look();
  });
  await pull(50, false);
  await expect(sheet).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.length).toBeGreaterThan(4);
  expect(seen.filter((top, i) => i > 0 && top < seen[i - 1]! - 1)).toEqual([]);
});

test("a sheet can be caught while it is still coming in, and stays under the finger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addStyleTag({ content: ":root { --time-press: 2s !important; }" });
  await button(page, "Thêm môn học").click();
  const sheet = page.getByRole("dialog", { name: "Thêm môn học" });
  await page.waitForTimeout(150);
  // Stopped halfway, so that the finger finds it.
  await sheet.evaluate((el) => { const [a] = el.getAnimations(); a!.pause(); a!.currentTime = 200; });
  const top = async () => (await sheet.boundingBox())!.y;
  const before = await top(), x = 90;
  expect(before).toBeGreaterThan(await sheet.evaluate((el) => (el as HTMLElement).offsetTop) + 20);
  await page.mouse.move(x, before + 15);
  await page.mouse.down();
  await page.mouse.move(x, before + 25);
  expect(Math.abs((await top()) - before - 10)).toBeLessThan(2);
  await page.mouse.up();
});

test("with less motion a dialog still fades, and does not travel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button(page, "Thêm môn học").click();
  const sheet = page.getByRole("dialog", { name: "Thêm môn học" });
  await settled(sheet);
  const top = (await sheet.boundingBox())!.y;
  await page.evaluate(() => {
    const seen: { top: number; opacity: number }[] = [];
    Object.assign(window, { seen });
    const look = () => { const el = document.querySelector(".sheet"); if (!el) return; seen.push({ top: el.getBoundingClientRect().top, opacity: Number(getComputedStyle(el.lastElementChild!).opacity) }); requestAnimationFrame(look); };
    look();
  });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { seen: { top: number; opacity: number }[] }).seen);
  expect(new Set(seen.map((s) => Math.round(s.top)))).toEqual(new Set([Math.round(top)]));
  expect(seen.some((s) => s.opacity > 0.05 && s.opacity < 0.95)).toBe(true);
});

test("the sheet is a 24 px dialog from 768 px", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await button(page, "Thêm môn học").click();
  const sheet = page.getByRole("dialog", { name: "Thêm môn học" });
  await settled(sheet);
  const box = (await sheet.boundingBox())!;
  expect(box.width).toBe(400);
  expect(box.x).toBe(184);
  expect(await sheet.evaluate((el) => el.style.getPropertyValue("--radius-round"))).toBe("24px");
});

test("saving without a name says what is wrong and keeps the dialog", async ({ page }) => {
  await button(page, "Thêm task").last().click();
  const name = page.getByLabel("Tên task");
  // Screen readers announce what appears in a live region that was already there.
  const live = page.getByRole("dialog").locator("[aria-live=polite]").first();
  await expect(live).toBeEmpty();
  await live.evaluate((el) => el.setAttribute("data-before", ""));
  await button(page, "Lưu task").click();
  await expect(page.locator("[data-before]")).toHaveText("Nhập tên task để lưu.");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription("Nhập tên task để lưu.");
  await name.fill("Ôn chương 5");
  await name.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Đã lưu task");
});

test("the error of a select is in a live region, which stays when the error goes", async ({ page }) => {
  const room = page.getByRole("combobox", { name: "Phòng học" });
  const live = page.locator("[aria-live=polite]").filter({ hasText: "Bạn chưa chọn phòng." });
  await expect(live).toHaveCount(1);
  await expect(room).toHaveAccessibleDescription("Bạn chưa chọn phòng.");
  await live.evaluate((el) => el.setAttribute("data-before", ""));
  await room.click();
  await page.getByRole("option", { name: "B4-302" }).click();
  await expect(room).not.toHaveAttribute("aria-invalid");
  await expect(page.locator("[data-before]")).toBeEmpty();
});

test("a glass button that becomes disabled stays the same element", async ({ page }) => {
  const resend = button(page, "Gửi lại mã");
  await expect(resend).toHaveClass(/glass/);
  await resend.evaluate((el) => el.setAttribute("data-before", ""));
  await resend.click();
  await expect(resend).toBeDisabled();
  await expect(resend.locator(".glass__optic")).toBeHidden(); // flat while disabled
  await expect(resend).toHaveAttribute("data-before");
  await expect(resend).toBeEnabled();
  await expect(resend).toHaveAttribute("data-before");
  await expect(resend.locator(".glass__optic")).toBeVisible();
});

test("toasts stack with 8 px gaps, at most three, and their action works", async ({ page }) => {
  for (let i = 0; i < 4; i++) await button(page, "Đã lưu").click();
  await expect(page.locator(".toast")).toHaveCount(3);
  await page.locator(".toast").last().evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const boxes = await page.locator(".toast").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  expect(boxes[1]!.top - boxes[0]!.bottom).toBeCloseTo(8, 0);
  expect(boxes[0]!.width).toBe(340);
  await button(page, "Có nút hoàn tác").click();
  await button(page, "Hoàn tác").click();
  await expect(page.locator(".toast").last()).toContainText("Đã khôi phục task");
});

test("popups keep their distance from the button", async ({ page }) => {
  const gap = async (name: string) => {
    const { opener, panel } = OVERLAYS.find((o) => o.name === name)!;
    await opener(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.evaluate(() => scrollBy(0, -60));
    const a = (await opener(page).boundingBox())!;
    await opener(page).click();
    await settled(panel(page).locator("xpath=ancestor-or-self::*[contains(@class,'overlay')]"));
    const b = (await page.locator(".overlay").boundingBox())!;
    await page.keyboard.press("Escape");
    await expect(page.locator(".overlay")).toHaveCount(0);
    return Math.max(b.y - a.y - a.height, a.y - b.y - b.height);
  };
  // Popups are placed on whole px, their buttons are not.
  expect(Math.abs(await gap("menu") - 8)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(await gap("popover") - 8)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(await gap("select") - 6)).toBeLessThanOrEqual(0.5);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
  test("everything that can be pressed is at least 44 px high, and wide enough", async ({ page }) => {
    const small = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(
      "button, input:not([type=hidden]), [role=menuitem], [role=menuitemcheckbox], [role=option]")]
      .filter((el) => el.checkVisibility() && !el.closest("nextjs-portal, [aria-hidden=true], [data-testid=app-icon]"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (!el.matches("[role=checkbox], [role=switch], [role=radio]:has(+ label)")) return r.height < 43.5 || r.width < 43.5;
        const overlay = document.querySelector(".overlay:not(.toast)");
        if (overlay && !overlay.contains(el)) return false; // it may lie under the panel, and was checked before
        // These are smaller than 44 px, so press near the top and the bottom of the row, above and below the control
        // itself and its label: every press has to land on one of the two.
        const label = document.querySelector<HTMLLabelElement>(`label[for="${el.id}"]`)!;
        el.scrollIntoView({ block: "center", behavior: "instant" });
        const row = el.parentElement!.getBoundingClientRect(), box = el.getBoundingClientRect(), text = label.getBoundingClientRect();
        return row.height < 43.5 || [box.x + box.width / 2, text.x + 4, text.right - 4].some((x) => [row.top + 1, row.bottom - 1].some((y) => {
          const hit = document.elementFromPoint(x, y);
          return !hit || !(el.contains(hit) || label.contains(hit));
        }));
      }).map((el) => `${el.textContent || el.getAttribute("aria-label")} ${el.getBoundingClientRect().width}×${el.getBoundingClientRect().height}`));
    expect(await small()).toEqual([]);
    for (const { name, opener, panel } of OVERLAYS) {
      await opener(page).click();
      await expect(panel(page)).toBeVisible();
      await settled(page.locator(".overlay").first());
      expect(await small(), name).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
    }
    await button(page, "Có nút hoàn tác").click();
    await settled(page.locator(".toast"));
    expect(await small(), "toast").toEqual([]);
  });

  test("a tap near the edge of its row works a switch and a checkbox, once", async ({ page }) => {
    for (const control of [page.getByRole("switch", { name: "Nhắc giờ vào lớp" }), page.getByRole("checkbox", { name: "Chương 7: Chuỗi số" })]) {
      await control.scrollIntoViewIfNeeded();
      const row = (await control.locator("..").boundingBox())!, box = (await control.boundingBox())!;
      let on = false;
      for (const x of [box.x + box.width / 2, row.x + row.width / 2]) for (const y of [row.y + 2, row.y + row.height - 2]) {
        await page.touchscreen.tap(x, y);
        await expect(control).toBeChecked({ checked: (on = !on) });
      }
    }
  });
});

test("the bar of the demo: the pill follows a press on a link and on a row of Thêm", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const nav = page.getByTestId("shell-demo").getByRole("navigation"), current = nav.locator("[aria-current]");
  await nav.getByRole("link", { name: "Học tập" }).click();
  await expect(current).toHaveText(["Học tập"]);
  await button(page, "Thêm màn hình khác").click();
  await page.getByRole("menuitem", { name: "Thống kê" }).click();
  await expect(current).toHaveAttribute("aria-label", "Thêm màn hình khác");
  await expect(page).toHaveURL(/ui-playground$/);
});

test("the tab bar of the demo: five tabs, the rest in a sheet that gives the focus back", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const bar = page.getByTestId("shell-demo").locator(".tab-bar__body");
  await bar.scrollIntoViewIfNeeded();
  await expect(bar.locator(".tab-bar__item")).toHaveText(["Hôm nay", "Lịch", "Task", "Hub", "Thêm"]);
  await button(bar, "Thêm màn hình khác").click();
  await expect(page.getByRole("dialog", { name: "Màn hình khác" }).getByRole("link")).toHaveCount(10);
  await page.keyboard.press("Escape");
  await expect(button(bar, "Thêm màn hình khác")).toBeFocused();
});

test("a long list scrolls inside its panel, also with the keyboard", async ({ page }) => {
  const list = page.getByRole("region", { name: "Danh sách mẫu" });
  await list.focus();
  await page.keyboard.press("End");
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  expect(await list.evaluate((el) => el.parentElement!.getBoundingClientRect().height)).toBe(288);
});

test("with forced colours the row of a menu under the mouse has a fill", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await button(page, "Tùy chọn task").click();
  const row = page.getByRole("menuitem").first();
  await row.hover();
  const same = await row.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.cssText = "forced-color-adjust:none;background:Highlight;color:HighlightText";
    const a = getComputedStyle(el), b = getComputedStyle(probe);
    return a.backgroundColor === b.backgroundColor && a.color === b.color;
  });
  expect(same).toBe(true);
});

test("a combobox shows its choice when it opens, filters while typing, and a press outside keeps the old choice", async ({ page }) => {
  const box = page.getByRole("combobox", { name: "Giảng đường" });
  await box.click();
  await expect(page.getByRole("option", { selected: true })).toBeInViewport();
  await page.keyboard.type("giang duong c12");
  await expect(page.getByRole("option")).toHaveCount(6);
  await page.getByRole("option", { name: "C121" }).click();
  await expect(box).toHaveValue("Giảng đường C121");
  await expect(box).toBeFocused();
  await page.keyboard.type("x");
  await expect(page.getByText("Không tìm thấy.")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(box).toHaveValue("Giảng đường C121");
});

test("tabs mark the open part and fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.getByRole("navigation", { name: "Phần của nhóm" }).locator("[aria-current=page]")).toHaveText("Thành viên");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

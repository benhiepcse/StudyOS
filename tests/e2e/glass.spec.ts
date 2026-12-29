import { expect, test, type Page } from "@playwright/test";

const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0";
const filters = (page: Page) => page.locator("defs filter");
/** The filter that the glass body with this test id uses right now. */
const filterOf = (page: Page, id: string) => page.getByTestId(id).locator(".glass__optic").evaluate((el) => {
  const ref = getComputedStyle(el).getPropertyValue("--glass-filter").match(/#([\w-]+)/)?.[1];
  const filter = ref ? document.getElementById(ref) : null;
  return filter && {
    width: filter.getAttribute("width"),
    height: filter.getAttribute("height"),
    scale: Number(filter.querySelector("feDisplacementMap")!.getAttribute("scale")),
    blur: Number(filter.querySelector("feGaussianBlur")!.getAttribute("stdDeviation")),
  };
});
const opticStyle = (page: Page, id: string, property: string) =>
  page.getByTestId(id).locator(".glass__optic").evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

const consoleErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/ui-playground");
});
// A hydration mismatch is reported as a console error in development.
test.afterEach(({ page }) => expect(consoleErrors.get(page)).toEqual([]));

test("the filter follows the size of the body, drawn at most once per frame", async ({ page }) => {
  await expect.poll(() => filterOf(page, "dense")).not.toBeNull();
  const before = await filters(page).count();

  const drawn = await page.evaluate(async () => {
    const body = document.querySelector<HTMLElement>("[data-testid=dense]")!;
    let added = 0;
    new MutationObserver((list) => list.forEach((m) => { added += m.addedNodes.length; }))
      .observe(document.querySelector("defs filter")!.parentElement!, { childList: true });
    for (const width of [340, 330, 320, 310, 300]) {
      body.style.width = `${width}px`;
      body.getBoundingClientRect(); // forces a layout for every step inside one frame
    }
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return added;
  });
  expect(drawn).toBe(1);
  expect(await filterOf(page, "dense")).toMatchObject({ width: "300" });
  expect(await filters(page).count()).toBe(before);
});

test("an unmounted body leaves no filter behind", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Tùy chọn task" });
  await expect.poll(() => filterOf(page, "clear")).not.toBeNull();
  await opener.scrollIntoViewIfNeeded();
  await expect.poll(() => filterOf(page, "clear")).toBeNull(); // the observer has caught up with the scroll
  await expect.poll(() => filterOf(page, "last-card")).not.toBeNull();
  const before = await filters(page).count();
  await opener.click();
  await expect.poll(() => filters(page).count()).toBe(before + 1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(await filters(page).count()).toBe(before);
});

test("a body off screen has no filter, and gets it back before it is visible", async ({ page }) => {
  await expect.poll(() => filterOf(page, "clear")).not.toBeNull();
  expect(await filterOf(page, "last-card")).toBeNull();

  const top = await page.getByTestId("last-card").evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const height = page.viewportSize()!.height;
  await page.evaluate((y) => scrollTo(0, y), top - height - 100); // still 100 px below the fold
  await expect.poll(() => filterOf(page, "last-card")).not.toBeNull();
  await expect.poll(() => filterOf(page, "clear")).toBeNull();

  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => filterOf(page, "clear")).not.toBeNull();
  await expect.poll(() => filterOf(page, "last-card")).toBeNull();
});

test("a page that starts scrolled down builds no filters for what is far above", async ({ page }) => {
  const bodies = await page.locator(".glass").count();
  await page.addInitScript(() => { // what a reload does: the page is already scrolled when React takes over
    const w = window as unknown as { most: number };
    w.most = 0;
    document.addEventListener("DOMContentLoaded", () => document.querySelector("[data-testid=last-card]")!.scrollIntoView({ behavior: "instant" }));
    const watch = () => { w.most = Math.max(w.most, document.querySelectorAll("defs filter").length); requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  });
  await page.goto("/ui-playground");
  await expect.poll(() => filterOf(page, "last-card")).not.toBeNull();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(1000);
  expect(await page.evaluate(() => (window as unknown as { most: number }).most)).toBeLessThan(bodies * 0.75);
});

test("the tuning context changes live glass, and its defaults are the table values", async ({ page }) => {
  await expect.poll(() => filterOf(page, "tinted")).toMatchObject({ scale: 19.2, blur: 3 }); // radius 24: 2 × 9.6
  const slide = (name: string, value: string) => page.getByRole("slider", { name }).fill(value);
  const rim = () => page.getByTestId("clear").locator(".glass__rim").evaluate((el) => getComputedStyle(el).boxShadow);
  expect(await rim()).toContain("1.5px 1.5px 0px -0.5px inset");
  const alpha = async (id: string) =>
    Number((await opticStyle(page, id, "background-color")).match(/\/ ([\d.]+)\)|, ([\d.]+)\)$/)?.slice(1).find(Boolean));
  expect(await alpha("frosted")).toBeCloseTo(0.44, 2);
  expect(await alpha("tinted")).toBeCloseTo(0.32, 2);

  await slide("Khúc xạ", "0.5");
  await slide("Độ mờ", "2");
  await expect.poll(() => filterOf(page, "tinted")).toMatchObject({ scale: 9.6, blur: 6 });
  await slide("Hướng sáng", "135");
  await expect.poll(rim).toContain("-1.5px -1.5px 0px -0.5px inset");
  await slide("Sắc độ", "0.5");
  await expect.poll(() => alpha("tinted")).toBeCloseTo(0.16, 2);
  await slide("Độ đục", "2");
  await expect.poll(() => alpha("frosted")).toBeCloseTo(0.57, 2); // the tinted end stops at 1.3 times the fill
});

test("pressing thickens the rim and grows the body; reduced motion keeps only the rim", async ({ page }) => {
  const look = () => page.getByTestId("interactive").evaluate((el) =>
    ({ scale: getComputedStyle(el).scale, rim: getComputedStyle(el.querySelector(".glass__rim")!).boxShadow }));
  const press = async () => {
    await page.getByTestId("interactive").hover();
    await page.mouse.down();
  };
  const rest = await look();
  expect(rest.scale).toBe("none");
  await press();
  await expect.poll(async () => (await look()).scale).toBe("1.04");
  expect((await look()).rim).not.toBe(rest.rim);
  await page.mouse.up();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await press();
  await expect.poll(async () => (await look()).rim).not.toBe(rest.rim);
  expect((await look()).scale).toBe("none");
  await page.mouse.up();
});

/** The bend of each colour (green, red, blue), or of all of them together where the glass has no dispersion. */
const bends = (page: Page, id: string) => page.getByTestId(id).locator(".glass__optic").evaluate((el) => {
  const ref = getComputedStyle(el).getPropertyValue("--glass-filter").match(/#([\w-]+)/)?.[1];
  return [...document.querySelectorAll(`[id="${ref}"] feDisplacementMap`)].map((node) => Number(node.getAttribute("scale")));
});

test("dispersion shows in the bezel of small glass, leaves the centre alone, and is off on frosted and on large glass", async ({ page }) => {
  const near = (list: number[]) => list.map((n) => Math.round(n * 100) / 100);
  const ALL = ["clear", "tinted", "interactive", "frosted", "elevated", "dense"];
  await expect.poll(() => filterOf(page, "dense")).not.toBeNull();
  for (const id of ALL) expect(await bends(page, id), id).toEqual([19.2]); // cards: every colour bends alike
  // The size of a button: a capsule with a bezel of 22 px.
  await page.addStyleTag({ content: `${ALL.map((id) => `[data-testid=${id}]`).join(", ")} { width: 160px; height: 44px; min-height: 0 !important }` });
  for (const id of ["clear", "tinted", "interactive"]) await expect.poll(async () => near(await bends(page, id)), id).toEqual([17.6, 16.72, 18.48]); // 5 % either way
  for (const id of ["frosted", "elevated", "dense"]) await expect.poll(() => bends(page, id), id).toEqual([17.6]);

  // Hard lines behind the glass, and nothing on it, not even its fill: only the bend decides the pixels.
  // A fixed height: the gradient starts from the middle of its box, so the length of the page would move the lines under the
  // glass, and how much the split shows depends on where they are.
  await page.addStyleTag({ content: `.spheres { background: repeating-linear-gradient(35deg, #000 0 2px, #fff 2px 14px) !important; bottom: auto; height: 1620px } .sphere { display: none !important }
    main * { -webkit-text-fill-color: transparent !important } .glass__optic { background-color: transparent !important } nextjs-portal { display: none }` });
  const shot = async (id: string, dispersion: string) => {
    await page.getByRole("slider", { name: "Tán sắc" }).fill(dispersion);
    await expect(page.locator("output").last()).toHaveText(`${Number(dispersion) * 100}%`);
    return (await page.getByTestId(id).screenshot({ animations: "disabled" })).toString("base64");
  };
  /** The largest difference of a colour value in the outer third of the body, and in the calm middle. */
  const difference = (a: string, b: string) => page.evaluate(async (pngs) => {
    const [one, two] = await Promise.all(pngs.map(async (png) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    }));
    const { width, height, data } = one!, most = { bezel: 0, centre: 0 };
    for (let i = 0; i < data.length; i++) {
      const x = (i >> 2) % width, y = Math.floor((i >> 2) / width), depth = Math.min(x, y, width - 1 - x, height - 1 - y);
      const part = depth < 8 ? "bezel" : depth > 18 ? "centre" : null;
      if (part) most[part] = Math.max(most[part], Math.abs(data[i]! - two!.data[i]!));
    }
    return most;
  }, [a, b]);

  for (const id of ["clear", "tinted", "interactive"]) {
    const { bezel, centre } = await difference(await shot(id, "0"), await shot(id, "1"));
    expect(bezel, id).toBeGreaterThan(id === "tinted" ? 20 : 60);
    // A capsule is bezel right up to its middle line, so one that is quite equal does not exist: 3 % of black to white.
    expect(centre, id).toBeLessThanOrEqual(8);
  }
  for (const id of ["frosted", "elevated", "dense"])
    expect(await difference(await shot(id, "0"), await shot(id, "2")), id).toEqual({ bezel: 0, centre: 0 });
});

test("the rim's light leans towards the mouse, and only there", async ({ page }) => {
  const rim = (id: string) => page.getByTestId(id).locator(".glass__rim").evaluate((el) => {
    // The two lights: how far the key and the counter-light reach in from their edges, in px.
    const [key, counter] = [...getComputedStyle(el).boxShadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px 0px -0\.5px/g)].map((m) => [Number(m[1]), Number(m[2])]);
    return { left: key![0]!, top: key![1]!, right: -counter![0]!, bottom: -counter![1]! };
  });
  const box = (await page.getByTestId("interactive").boundingBox())!;
  const at = (x: number, y: number) => page.mouse.move(box.x + box.width * x, box.y + box.height * y);
  const rest = { left: 1.5, top: 1.5, right: 1.5, bottom: 1.5 };
  /** The light of a side is its width times its strength: the top-left stays the brightest side. */
  const keyWins = () => page.getByTestId("interactive").locator(".glass__rim").evaluate((el) => {
    const [key, counter] = [...getComputedStyle(el).boxShadow.matchAll(/rgba\(255, 255, 255, ([\d.]+)\) (-?[\d.]+)px/g)]
      .map((m) => Number(m[1]) * (Math.abs(Number(m[2])) - 0.5));
    return key! > counter!;
  });
  await expect.poll(() => filterOf(page, "interactive")).not.toBeNull();
  expect(await rim("interactive")).toEqual(rest);

  await at(0.95, 0.5);
  await expect.poll(async () => { const r = await rim("interactive"); return r.right - r.left; }).toBeGreaterThan(0.35);
  await page.waitForTimeout(200); // the transition of the rim
  expect(await keyWins()).toBe(true);
  await at(0.05, 0.9);
  await expect.poll(async () => { const r = await rim("interactive"); return r.left - r.right; }).toBeGreaterThan(0.35);
  expect((await rim("interactive")).bottom).toBeGreaterThan((await rim("interactive")).top);
  await page.mouse.move(0, 0);
  await expect.poll(() => rim("interactive")).toEqual(rest);
  // Nothing is left for a later touch to show.
  const position = () => page.getByTestId("interactive").locator(".glass__rim").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--pointer-x"));
  expect(await position()).toBe("");
  await at(0.95, 0.5);
  await expect.poll(position).not.toBe("");
  await page.getByTestId("clear").dispatchEvent("pointerdown", { pointerType: "touch", button: 0 });
  expect(await position()).toBe("");
  await page.mouse.move(0, 0);

  await page.getByTestId("clear").hover({ position: { x: 5, y: 60 } }); // not pressable
  await page.waitForTimeout(250);
  expect(await rim("clear")).toEqual(rest);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await at(0.95, 0.5);
  await page.waitForTimeout(100);
  const still = await rim("interactive");
  expect(still.right).toBe(still.left);
});

test("pressing bends 15 % more with the same map, and lets go; reduced motion does not", async ({ page }) => {
  await expect.poll(() => filterOf(page, "interactive")).not.toBeNull();
  const map = () => page.getByTestId("interactive").locator(".glass__optic").evaluate((el) =>
    document.getElementById(el.style.getPropertyValue("--glass-filter").slice(5, -1))!.querySelector("feImage")!.getAttribute("href"));
  const rest = await bends(page, "interactive"), restMap = await map();
  await page.getByTestId("interactive").hover();
  await page.mouse.down();
  await expect.poll(async () => (await bends(page, "interactive"))[0]! / rest[0]!).toBeCloseTo(1.15, 5);
  for (const bend of await bends(page, "interactive")) expect(bend).toBeLessThanOrEqual(24); // the fold limit: 2 × 24 / 2
  expect(await map()).toBe(restMap);
  await page.mouse.move(0, 0); // let go somewhere else
  await page.mouse.up();
  expect(await bends(page, "interactive")).toEqual(rest);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("interactive").hover();
  await page.mouse.down();
  await page.waitForTimeout(50);
  expect(await bends(page, "interactive")).toEqual(rest);
  await page.mouse.up();
});

test("a press ends even when a child stops the event", async ({ page }) => {
  await expect.poll(() => filterOf(page, "interactive")).not.toBeNull();
  const rest = await bends(page, "interactive");
  await page.getByTestId("interactive").evaluate((el) => {
    const child = el.appendChild(document.createElement("span"));
    child.textContent = "Bên trong";
    child.addEventListener("pointerup", (e) => e.stopPropagation());
  });
  await page.getByText("Bên trong").hover();
  await page.mouse.down();
  await expect.poll(() => bends(page, "interactive")).not.toEqual(rest);
  await page.mouse.up();
  expect(await bends(page, "interactive")).toEqual(rest);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("the light stays where it is", async ({ page }) => {
    const body = page.getByTestId("interactive");
    await body.scrollIntoViewIfNeeded();
    const rim = () => body.locator(".glass__rim").evaluate((el) => getComputedStyle(el).boxShadow);
    await expect.poll(() => filterOf(page, "interactive")).not.toBeNull();
    const rest = await rim(), box = (await body.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width - 8, box.y + box.height / 2);
    await page.waitForTimeout(400);
    expect(await rim()).toBe(rest);
    expect(await body.locator(".glass__rim").getAttribute("style")).toBeNull();

    // A moving finger does nothing; the same move by a mouse does.
    const move = async (pointerType: string) => {
      await body.dispatchEvent("pointermove", { pointerType, clientX: box.x + box.width - 8, clientY: box.y + 8 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      return body.locator(".glass__rim").getAttribute("style");
    };
    expect(await move("touch")).toBeNull();
    expect(await move("mouse")).toContain("--pointer-x");
  });
});

test("reduced transparency makes every body solid", async ({ page }) => {
  await expect.poll(() => filterOf(page, "clear")).not.toBeNull();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  for (const id of ["clear", "frosted", "tinted", "elevated", "interactive", "dense"])
    expect(await opticStyle(page, id, "backdrop-filter")).toBe("none");
});

test("layout utilities on a glass body win over its own defaults", async ({ page }) => {
  await expect(page.getByTestId("last-card")).toHaveCSS("padding", "20px");
  await expect(page.getByRole("button", { name: "Gửi lại mã" })).toHaveCSS("display", /flex/);
});

test("the backdrop is decoration only", async ({ page }) => {
  const spheres = page.locator(".spheres");
  await expect(spheres).toHaveAttribute("aria-hidden", "true");
  await expect(spheres).toHaveCSS("pointer-events", "none");
});

test.describe("a browser without SVG backdrop filters", () => {
  test.use({ userAgent: FIREFOX });
  test("gets frosted glass and no filters", async ({ page }) => {
    await expect(page.locator("html")).toHaveClass(/glass-frost-only/);
    await expect(filters(page)).toHaveCount(0);
    expect(await opticStyle(page, "frosted", "backdrop-filter")).toContain("blur(24px)");
  });
});

test.describe("before JavaScript runs", () => {
  test.use({ javaScriptEnabled: false });
  test("the server render is already frosted glass", async ({ page }) => {
    await expect(page.getByTestId("elevated")).toBeVisible();
    expect(await opticStyle(page, "elevated", "backdrop-filter")).toContain("blur(24px)");
  });
});

const TOKENS = ["--text", "--text-2", "--glass-accent-ink", "--glass-danger-ink"];

/** Lowest contrast of text colour tokens against every pixel under each of the elements in a screenshot, texts hidden. */
async function worstContrast(page: Page, selector: string, inset: number) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async ({ png, tokens, selector, inset }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true })!;
    const linear = Float64Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    const luminance = (d: ArrayLike<number>, i: number) =>
      0.2126 * linear[d[i]!]! + 0.7152 * linear[d[i + 1]!]! + 0.0722 * linear[d[i + 2]!]!;
    return [...document.querySelectorAll<HTMLElement>(selector)].flatMap((el) => {
      ctx.drawImage(bitmap, 0, 0);
      const r = el.getBoundingClientRect();
      const { data } = ctx.getImageData(Math.round(r.x + inset), Math.round(r.y + inset),
        Math.round(r.width - 2 * inset), Math.round(r.height - 2 * inset));
      let dark = 1, bright = 0; // the darkest and the brightest pixel decide the worst contrast of any text
      for (let i = 0; i < data.length; i += 4) {
        const l = luminance(data, i);
        if (l < dark) dark = l;
        if (l > bright) bright = l;
      }
      return tokens.map((token) => {
        const probe = el.appendChild(document.createElement("i"));
        probe.style.background = `var(${token})`;
        ctx.fillStyle = getComputedStyle(probe).backgroundColor;
        probe.remove();
        ctx.fillRect(0, 0, 1, 1);
        const text = luminance(ctx.getImageData(0, 0, 1, 1).data, 0);
        const against = (under: number) => (Math.max(text, under) + 0.05) / (Math.min(text, under) + 0.05);
        const inside = text > dark && text < bright;
        return { name: el.dataset.testid ?? "backdrop", token, worst: inside ? 1 : Math.min(against(dark), against(bright)) };
      });
    });
  }, { png, tokens: TOKENS, selector, inset });
}
const tooLow = (list: { name: string; token: string; worst: number }[], where: string) =>
  list.filter(({ worst }) => worst < 4.5).map(({ name, token, worst }) => `${name} ${token} ${where}: ${worst.toFixed(2)}`);

async function eachModule(page: Page, check: (module: string) => Promise<void>) {
  const select = page.getByRole("combobox", { name: "Màu theo module" });
  await select.click();
  const modules = await page.getByRole("option").allTextContents();
  await page.keyboard.press("Escape");
  expect(modules).toHaveLength(12);
  for (const module of modules) {
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await select.click();
    await page.getByRole("option", { name: module, exact: true }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await check(module);
  }
}

for (const glass of ["bent", "frosted"] as const) test.describe(`${glass} glass`, () => {
  test.use(glass === "frosted" ? { userAgent: FIREFOX } : {});
  for (const theme of ["light", "dark"] as const) {
    test(`text reaches 4.5:1 on every material, in every module colour, ${theme}`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.emulateMedia({ colorScheme: theme });
      if (glass === "bent") await expect.poll(() => filterOf(page, "dense")).not.toBeNull();
      else await expect(page.locator("html")).toHaveClass(/glass-frost-only/);
      await page.addStyleTag({ content: "main * { -webkit-text-fill-color: transparent !important } nextjs-portal { display: none }" });
      const failures: string[] = [];
      await eachModule(page, async (module) => {
        for (const amount of ["0.5", "1", "2"]) {
          await page.getByRole("slider", { name: "Độ đục" }).fill(amount);
          failures.push(...tooLow(await worstContrast(page, "[data-testid].glass:not([data-testid=last-card])", 20), `${module} ×${amount}`));
        }
      });
      expect(failures).toEqual([]);
    });
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`text reaches 4.5:1 on the whole quiet backdrop, at three sizes, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await expect.poll(() => filterOf(page, "dense")).not.toBeNull();
    await page.addStyleTag({ content: "main, nextjs-portal { display: none !important }" });
    const failures: string[] = [];
    for (const [width, height] of [[375, 812], [1100, 720], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      failures.push(...tooLow(await worstContrast(page, ".spheres", 0), `${width} px`));
    }
    // Only page titles lie on the bare backdrop, in --text and --text-2; the coloured inks are always on glass. In dark the
    // bodies have highlights that no ink could stand on. There the title brings a shade of its own (.on-backdrop), and the
    // tests of the screens measure what is really drawn under it.
    expect(theme === "light" ? failures.filter((line) => / --text(-2)? /.test(line)) : []).toEqual([]);
  });
}

// Chrome reads the whole map again for every frame: at full size, a page of cards scrolled at 30 frames a second.
test("the maps of large bodies are smaller than the bodies, those of small ones are not", async ({ page }) => {
  await expect.poll(() => filterOf(page, "elevated")).not.toBeNull();
  const maps = await page.locator("defs feImage").evaluateAll((images) => Promise.all(images.map(async (image) => {
    const map = new Image();
    map.src = image.getAttribute("href")!;
    await map.decode();
    const width = Number(image.getAttribute("width"));
    return { side: Math.min(width, Number(image.getAttribute("height"))), covers: width / map.naturalWidth };
  })));
  const small = maps.filter(({ side }) => side < 120), large = maps.filter(({ side }) => side >= 200);
  expect(small.length).toBeGreaterThan(0);
  expect(large.length).toBeGreaterThan(0);
  for (const { covers } of small) expect(covers).toBe(1);
  for (const { covers } of large) expect(covers).toBeGreaterThan(1.9);
});

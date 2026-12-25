import type { Page } from "@playwright/test";

export interface Contrast { what: string; ratio: number; need: number }

/** The contrast of every text (4.5:1), icon (3:1) and form control outline (3:1) on screen inside `scope`, against the
    worst pixel that is really drawn under or around it. Disabled parts are left out, as WCAG does. So is the count on a round
    badge: its box is wider than the circle, and its colours are those of a primary button, which are measured. */
export async function contrastOnScreen(page: Page, scope: string): Promise<Contrast[]> {
  await page.evaluate(() => document.fonts.ready.then(() => {})); // text moves when its font arrives
  const items = await page.evaluate((scope) => {
    // Selected text has the browser's own colours and shows through the transparent text of the second picture.
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && focused.selectionStart !== null) focused.setSelectionRange(0, 0);
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgb = (color: string) => {
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const found: { what: string; color: number[]; need: number; boxes: number[][] }[] = [];
    const skip = (el: Element) => !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
      el.closest(".sr-only, :disabled, [aria-disabled=true], [data-disabled], [data-testid=app-icon], [aria-busy=true], [data-badge], nextjs-portal") ||
      (el.closest("label")?.control as HTMLButtonElement | null | undefined)?.disabled || el.matches(".control-edge:has(> :disabled)");
    const onTop = (el: Element, [x, y, w, h]: number[]) => {
      const hit = document.elementFromPoint(x! + w! / 2, y! + h! / 2);
      return !hit || hit.contains(el) || el.contains(hit) || el.closest("[role=menu], [role=listbox], [role=tooltip], li") !== null;
    };
    const add = (el: Element, what: string, color: string, need: number, rects: Iterable<DOMRect>, edge = false) => {
      // Only what shows: a row of a scrolling list can be cut off by its edge, and a long name ends in dots.
      const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (let box: Element | null = edge ? el.parentElement : el; box; box = box.parentElement) {
        // An outline is measured just outside its field, so only a scrolling box can hide that strip.
        if (!(edge ? /auto|scroll/ : /auto|scroll|hidden|clip/).test(getComputedStyle(box).overflowY) || box === document.documentElement || box === document.body) continue;
        const b = box.getBoundingClientRect();
        view.left = Math.max(view.left, Math.ceil(b.left)); view.top = Math.max(view.top, Math.ceil(b.top));
        // The last rows above a round corner are cut by its curve, through a tile and the icon on it.
        const curve = parseFloat(getComputedStyle(box).borderBottomLeftRadius) ? 2 : 0;
        view.right = Math.min(view.right, Math.floor(b.right)); view.bottom = Math.min(view.bottom, Math.floor(b.bottom) - curve);
      }
      const boxes = [...rects].map((r) => {
        const x = Math.max(view.left, Math.floor(r.x)), y = Math.max(view.top, Math.floor(r.y));
        return [x, y, Math.min(view.right, Math.ceil(r.right)) - x, Math.min(view.bottom, Math.ceil(r.bottom)) - y];
      }).filter(([, , w, h]) => w! > 1 && h! > 1);
      if (boxes.length && (edge || onTop(el, boxes[0]!))) found.push({ what, color: rgb(color), need, boxes });
    };
    for (const root of document.querySelectorAll(scope)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode, el = node.parentElement!;
        if (!node.textContent!.trim() || skip(el) || el.closest("svg, script, style, select")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        add(el, `text "${node.textContent!.trim().slice(0, 40)}"`, getComputedStyle(el).color, 4.5, range.getClientRects());
      }
      for (const el of root.querySelectorAll<HTMLInputElement>("textarea, input:not([type=range], [type=hidden], [type=checkbox])")) {
        if (skip(el)) continue;
        const r = el.getBoundingClientRect(), box = [new DOMRect(r.x + 16, r.y + 8, Math.min(r.width - 32, 160), r.height - 16)];
        add(el, `input "${el.value || el.placeholder}"`, getComputedStyle(el, el.value ? null : "::placeholder").color, 4.5, box);
      }
      for (const svg of root.querySelectorAll("svg"))
        if (!skip(svg)) add(svg, `icon ${svg.getAttribute("class")}`, getComputedStyle(svg).color, 3, [svg.getBoundingClientRect()]);
      for (const el of root.querySelectorAll(".control-edge")) {
        const edge = getComputedStyle(el, "::after");
        if (skip(el) || edge.display === "none" || el.matches(":focus, :has(:focus)")) continue; // a focus ring is around it
        // Strips above and below the outline, past the 1 px edge line of glass, and the strip just inside it.
        const r = el.getBoundingClientRect(), x = r.x + r.height / 2, w = r.width - r.height;
        const around = [new DOMRect(x, r.y - 5, w, 3), new DOMRect(x, r.bottom + 2, w, 3), ...(el.matches("[role=switch]") ? [] : [new DOMRect(x, r.y + 3, w, 2)])];
        add(el, `outline of ${el.parentElement!.querySelector("label")?.textContent ?? el.id}`, edge.borderTopColor, 3, w > 2 ? around : [new DOMRect(r.x, r.y - 4, r.width, 3)], true);
      }
    }
    return found;
  }, scope);

  // The page without the texts and icons that are measured. Everything else stays, also the texts behind an overlay.
  const root = scope.split(",").map((s) => s.trim());
  const style = await page.addStyleTag({ content:
    `${root.map((s) => `${s}, ${s} *`).join(", ")} { -webkit-text-fill-color: transparent !important; caret-color: transparent !important }
     ${root.map((s) => `${s} svg`).join(", ")} { visibility: hidden !important }
     ${root.map((s) => `${s} .control-edge::after`).join(", ")} { border-color: transparent !important }
     nextjs-portal, [data-badge] { display: none !important }` });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const png = (await page.screenshot({ scale: "css" })).toString("base64");
  await style.evaluate((el) => (el as Element).remove());

  return page.evaluate(async ({ png, items }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    const luminance = (d: ArrayLike<number>, i: number) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, k) => {
      const c = d[i + k]! / 255;
      return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
    return items.map(({ what, color, need, boxes }) => {
      const ink = luminance(color, 0);
      let ratio = Infinity;
      for (const [x, y, w, h] of boxes) {
        const { data } = ctx.getImageData(x!, y!, w!, h!);
        for (let i = 0; i < data.length; i += 4) {
          const under = luminance(data, i);
          ratio = Math.min(ratio, (Math.max(ink, under) + 0.05) / (Math.min(ink, under) + 0.05));
        }
      }
      return { what, ratio: Math.round(ratio * 100) / 100, need };
    });
  }, { png, items });
}

export const tooLow = (list: Contrast[], where = "") =>
  list.filter(({ ratio, need }) => ratio < need).map(({ what, ratio, need }) => `${where} ${what}: ${ratio} < ${need}`);

/** Scrolls through the page and measures `scope` on every screenful. */
export async function contrastOnPage(page: Page, scope: string): Promise<Contrast[]> {
  const all: Contrast[] = [];
  const { height, screen } = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, screen: innerHeight }));
  for (let y = 0; y < height; y += screen - 120) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(200); // the filters of bodies that came near
    all.push(...await contrastOnScreen(page, scope));
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  return all;
}

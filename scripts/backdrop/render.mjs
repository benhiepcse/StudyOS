// Draws the backdrop of the app: node scripts/backdrop/render.mjs [quick]. Needs the Chromium of Playwright; writes public/backdrop/*.webp.
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const quick = process.argv[2] === "quick", out = new URL("../../public/backdrop/", import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=default", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
await page.goto(pathToFileURL(fileURLToPath(new URL("scene.html", import.meta.url))).href);
for (const [shape, w, h] of [["wide", 2560, 1440], ["tall", 1080, 2160]]) for (const theme of ["dark", "light"]) {
  const k = quick ? .4 : 1, url = await page.evaluate(([w, h, dark, n]) => window.draw(w, h, dark, n), [Math.round(w * k), Math.round(h * k), theme === "dark", quick ? 3 : 12]);
  const file = fileURLToPath(new URL(`${shape}-${theme}.webp`, out));
  const { size } = await sharp(Buffer.from(url.split(",")[1], "base64")).webp({ quality: 86, smartSubsample: true }).toFile(file);
  console.log(`${shape}-${theme}`, Math.round(size / 1024), "KB");
}
await browser.close();

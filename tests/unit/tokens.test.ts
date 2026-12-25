import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const MODULES = ["dashboard", "courses", "tasks", "calendar", "focus", "hub",
  "analytics", "documents", "ai", "grades", "goals", "exams"];
const STATUSES = ["overdue", "warning", "completed", "progress", "low"];
const css = readFileSync(new URL("../../src/shared/ui/tokens.css", import.meta.url), "utf8");

/** The hex colour tokens as one theme sees them: light-dark() picks a side, var() is followed. */
function readTokens(theme: "light" | "dark") {
  const raw = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
  const resolve = (value = ""): string => {
    const pair = value.match(/^light-dark\((#\w+),\s*(#\w+)\)$/);
    if (pair) return pair[theme === "light" ? 1 : 2]!;
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    return ref ? resolve(raw[ref[1]!]) : value;
  };
  return Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, resolve(value)]));
}

/** Every value a light-dark() token has in the file, the :root one first: glass materials override some of them. */
const values = (name: string, theme: "light" | "dark") =>
  [...css.matchAll(new RegExp(`${name}: light-dark\\((#\\w+), (#\\w+)\\)`, "g"))].map((m) => m[theme === "light" ? 1 : 2]!);
const first = (name: string, theme: "light" | "dark") => values(name, theme)[0]!;
const dangerInks = (theme: "light" | "dark") => values("--glass-danger-ink", theme);

/** WCAG 2.x contrast ratio of two #rrggbb colours. */
function contrast(a = "", b = "") {
  const luminance = (hex: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a #rrggbb colour: "${hex}"`);
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

test("contrast matches the WCAG reference values", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

describe.each(["light", "dark"] as const)("%s theme", (theme) => {
  const t = () => readTokens(theme);

  test("text and primary button reach AA", () => {
    expect(contrast(t()["--text"], t()["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t()["--text"], t()["--surface"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t()["--text-2"], t()["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t()["--text-2"], t()["--surface"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t()["--on-primary"], t()["--primary"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t()["--destructive-foreground"], t()["--destructive"])).toBeGreaterThanOrEqual(4.5);
  });

  test("text and danger rows reach AA on a highlighted row", () => {
    // --text-2 does not (4.0:1), so highlighted rows use --text.
    expect(contrast(t()["--text"], t()["--primary-tint"])).toBeGreaterThanOrEqual(4.5);
    for (const ink of dangerInks(theme)) expect(contrast(ink, t()["--primary-tint"])).toBeGreaterThanOrEqual(4.5);
  });

  test("the outline of a form control reaches 3:1 on the page and on a surface", () => {
    for (const under of ["--bg", "--surface"])
      expect(contrast(first("--control-edge", theme), t()[under])).toBeGreaterThanOrEqual(3);
  });

  test.each(MODULES)("a white symbol on the %s tile reaches 3:1", (name) => {
    expect(contrast(t()["--on-module"], t()[`--mod-${name}`])).toBeGreaterThanOrEqual(3);
  });

  test.each(MODULES)("module %s ink reaches AA on surface", (name) => {
    expect(contrast(t()[`--mod-${name}-ink`], t()["--surface"])).toBeGreaterThanOrEqual(4.5);
  });

  test.each(STATUSES)("status %s ink reaches AA on surface", (name) => {
    expect(contrast(t()[`--st-${name}-ink`], t()["--surface"])).toBeGreaterThanOrEqual(4.5);
  });
});

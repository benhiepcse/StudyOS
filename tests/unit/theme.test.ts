import { afterEach, expect, test, vi } from "vitest";
import { setTheme } from "@/shared/ui/theme";

afterEach(() => vi.unstubAllGlobals());

function fakeBrowser() {
  const dataset: Record<string, string> = {};
  const stored = new Map<string, string>();
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", {
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k),
  });
  return { dataset, stored };
}

test("a chosen theme is put on <html> and remembered; system clears both", () => {
  const { dataset, stored } = fakeBrowser();
  setTheme("dark");
  expect(dataset.theme).toBe("dark");
  expect(stored.get("theme")).toBe("dark");
  setTheme("system");
  expect("theme" in dataset).toBe(false);
  expect(stored.has("theme")).toBe(false);
});

test("blocked storage still applies the theme", () => {
  const { dataset } = fakeBrowser();
  vi.stubGlobal("localStorage", { setItem: () => { throw new Error("blocked"); } });
  setTheme("light");
  expect(dataset.theme).toBe("light");
});

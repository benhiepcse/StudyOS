import { afterEach, expect, test, vi } from "vitest";
import { motionScript, setMotion } from "@/shared/ui/motion";

afterEach(() => vi.unstubAllGlobals());

test("the motion of the backdrop is put on <html> and remembered; off clears both, and the script restores it", () => {
  const dataset: Record<string, string> = {}, stored = new Map<string, string>();
  vi.stubGlobal("document", { documentElement: { dataset } });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v), removeItem: (k: string) => stored.delete(k),
  });
  const restored = () => { delete dataset.motion; new Function(motionScript)(); return dataset.motion; };
  setMotion("rich");
  expect(dataset.motion).toBe("rich");
  expect(restored()).toBe("rich");
  setMotion("off");
  expect("motion" in dataset).toBe(false);
  expect(stored.size).toBe(0);
  stored.set("motion", "\"><script>");
  expect(restored()).toBeUndefined();
});

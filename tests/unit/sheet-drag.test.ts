import { expect, it } from "vitest";
import { lengthOf, resisted, speedOf, springStep, thrown } from "@/shared/ui/sheetDrag";

it("reads where a sheet is, also halfway through its animation", () => {
  expect(lengthOf("none", 400)).toBe(0);
  expect(lengthOf("0px", 400)).toBe(0);
  expect(lengthOf("0px 12.5px", 400)).toBe(12.5);
  expect(lengthOf("0px -8px", 400)).toBe(-8);
  expect(lengthOf("0px calc(50% + 8px)", 400)).toBe(208);
});

it("knows the speed of the last moment only", () => {
  expect(speedOf([{ at: 0, y: 0 }, { at: 950, y: 10 }, { at: 1000, y: 40 }], 1000)).toBe(600);
  expect(speedOf([{ at: 0, y: 0 }, { at: 50, y: 40 }], 300)).toBe(0); // it had stopped
  expect(speedOf([{ at: 10, y: 5 }], 10)).toBe(0);
});

it("throws further when it is faster, and in the same direction", () => {
  expect(thrown(500)).toBeCloseTo(249.5, 1);
  expect(thrown(-500)).toBe(-thrown(500));
});

it("resists more the further it is pulled, and never passes its size", () => {
  expect(resisted(-20, 400)).toBeGreaterThan(-20);
  expect(resisted(-200, 400) / -200).toBeLessThan(resisted(-20, 400) / -20);
  expect(resisted(-1e6, 400)).toBeGreaterThan(-400);
});

it("comes to rest at its place, and swings past it only when damped less", () => {
  const run = (damping: number) => {
    let x = 100, v = 0, low = 100;
    for (let i = 0; i < 60; i++) { [x, v] = springStep(x, v, 1 / 60, damping, 0.3); low = Math.min(low, x); }
    return { x, low };
  };
  expect(Math.abs(run(1).x)).toBeLessThan(0.1);
  expect(run(1).low).toBeGreaterThan(-0.5);
  expect(run(0.8).low).toBeLessThan(-0.5);
});

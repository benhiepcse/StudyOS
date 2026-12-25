import { expect, test } from "vitest";
import { DISPERSION, optics, type Material } from "@/shared/glass/materials";

test("bevel: bezel is the radius, displacement 0.4 of it", () => {
  expect(optics("elevated", 24)).toEqual({ bezel: 24, displacement: 9.6, blur: 12, dispersion: 0, profile: "bevel" });
});

test("convex: displacement is half the radius", () => {
  expect(optics("clear", 22, "convex")).toEqual({ bezel: 22, displacement: 11, blur: 1, dispersion: DISPERSION, profile: "convex" });
});

test.each<[Material, number]>([["clear", 1], ["frosted", 14], ["tinted", 3], ["elevated", 12], ["interactive", 1], ["dense", 18]])(
  "%s blurs %i px and is a bevel by default", (material, blur) => {
    expect(optics(material, 20)).toMatchObject({ blur, profile: "bevel" });
  });

test("only materials with little blur split the colours", () => {
  const split = (["clear", "frosted", "tinted", "elevated", "interactive", "dense"] as const).filter((m) => optics(m, 20).dispersion > 0);
  expect(split).toEqual(["clear", "tinted", "interactive"]);
});

import { expect, test } from "vitest";
import { profilePatch } from "@/modules/identity/schema";
import { zoneOptions } from "@/shared/time/zoneList";

test("the list has current IANA names, each once, and the server accepts every one", () => {
  const zones = zoneOptions("Asia/Ho_Chi_Minh");
  const names = zones.map((zone) => zone.value);
  expect(new Set(names).size).toBe(names.length);
  expect(names.length).toBeGreaterThan(300);
  expect(names).toEqual(expect.arrayContaining(["Asia/Ho_Chi_Minh", "Asia/Kolkata", "Europe/Kyiv", "UTC"]));
  expect(names).not.toContain("Asia/Saigon");
  expect(names.filter((timezone) => !profilePatch.safeParse({ timezone }).success)).toEqual([]);
  expect(zones.find((zone) => zone.value === "Asia/Ho_Chi_Minh")!.note).toMatch(/\+7/);
});

test("the zone of the profile is always in it", () => {
  expect(zoneOptions("Etc/GMT+5").map((zone) => zone.value)).toContain("Etc/GMT+5");
});

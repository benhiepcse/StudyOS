import { expect, test } from "@playwright/test";

test("the playground is not in the production build, and other pages ask for a sign-in", async ({ request }) => {
  expect((await request.get("/ui-playground")).status()).toBe(404);
  const today = await request.get("/today", { maxRedirects: 0 });
  expect(today.headers().location).toBe("/sign-in?next=%2Ftoday");
});

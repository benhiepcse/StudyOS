import { defineConfig, devices } from "@playwright/test";

// Another worktree can run its tests at the same time on ports of its own.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const DEV_PORT = Number(process.env.E2E_DEV_PORT ?? 3101);
const chrome = devices["Desktop Chrome"];
// /ui-playground is a 404 in production, so its tests run against the development server.
const DEV_ONLY = /(glass|playground|contrast|app-icon|theme|change-password|inputs)\.spec\.ts/;
const ENGINES = /engines(-app)?\.spec\.ts/;
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 2, // the contrast tests take hundreds of screenshots of glass, which is heavy on the machine
  projects: [
    { name: "chromium", testIgnore: [DEV_ONLY, ENGINES], use: { ...chrome, baseURL: `http://127.0.0.1:${PORT}` } },
    { name: "dev", testMatch: DEV_ONLY, use: { ...chrome, baseURL: DEV_URL } },
    { name: "firefox", testMatch: ENGINES, use: { ...devices["Desktop Firefox"], baseURL: DEV_URL } },
    { name: "webkit", testMatch: ENGINES, use: { ...devices["Desktop Safari"], baseURL: DEV_URL } },
  ],
  webServer: [
    {
      command: `npm run build && npm run start -- -p ${PORT}`,
      port: PORT,
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      command: `npm run dev -- -p ${DEV_PORT}`,
      url: `${DEV_URL}/ui-playground`,
      timeout: 180_000,
      reuseExistingServer: false,
    },
  ],
});

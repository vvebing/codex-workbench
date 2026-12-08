import { defineConfig } from "@playwright/test";
const port = Number(process.env.E2E_PORT ?? 5181);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("E2E_PORT must be an integer between 1 and 65535");
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 35_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  use: {
    baseURL,
    // Existing fixtures assert the Chinese interface explicitly.
    locale: "zh-CN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        // Keep the native user agent: Monaco chooses shortcuts from it, while
        // Playwright's ControlOrMeta follows the host operating system.
        browserName: "chromium",
        viewport: { width: 1440, height: 1000 },
      },
    },
  ],
  webServer: {
    command: process.env.E2E_PRODUCTION
      ? "node tests/fixtures/production-server.mjs"
      : `npm run dev -- --port ${port} --strictPort`,
    env: { PORT: String(port) },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90_000,
  },
});

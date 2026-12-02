import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: external
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        port: PORT,
        reuseExistingServer: true,
        timeout: 120_000,
        env: {
          HP_ALLOW_EPHEMERAL_DB: "1",
          HP_EMAIL_DEV_LOG: "1",
          PGLITE_DIR: `.data/e2e-${Date.now()}`,
          SCREENSHOT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
          AUTH_SECRET: "e2e-secret",
          NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
        },
      },
});

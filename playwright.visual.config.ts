import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/** Screenshot generation for the README. See tests/visual/screenshots.spec.ts. */
export default defineConfig({
  ...base,
  testDir: "tests/visual",
  projects: [{ name: "visual", use: { ...base.projects?.[0]?.use, viewport: { width: 1440, height: 900 } } }],
});

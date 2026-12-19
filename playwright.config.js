import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/test/ui.spec.js",
  workers: 1,
  timeout: 180000,
  expect: { timeout: 60000 },
  use: {
    channel: process.env.CHROME_CHANNEL || "chrome",
    baseURL: process.env.KAABO_URL || "http://127.0.0.1:3190",
  },
});

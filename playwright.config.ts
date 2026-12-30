import { defineConfig } from "@playwright/test";

const local = "http://127.0.0.1:5188";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: process.env.BASE_URL || local,
    locale: "bg-BG",
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: process.env.BASE_URL
    ? []
    : {
        command: "npm run dev -- --host 127.0.0.1 --port 5188 --strictPort",
        url: local,
      },
});

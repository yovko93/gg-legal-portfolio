import { defineConfig } from "@playwright/test";
import { isLoopback } from "./shared/inquiry.ts";

const target = process.env.CHECK_BUILD;
const preview = Boolean(target);
const port = preview ? 4188 : 5188;
const local = "http://127.0.0.1:" + port;
const existing = !preview && process.env.BASE_URL;
const baseURL = existing || local;
const url = new URL(baseURL);
if (!isLoopback(url.hostname) || url.protocol !== "http:" || url.origin !== baseURL.replace(/\/$/, "")) {
  throw new Error("Run browser tests only against a local HTTP origin.");
}

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const fixtureBuild = target === "staging" || target === "production";
export default defineConfig({
  testDir: "./e2e",
  testMatch: fixtureBuild ? "**/build.spec.ts" : "**/*.spec.ts",
  testIgnore: preview ? [] : ["**/build.spec.ts"],
  forbidOnly: true,
  preserveOutput: "never",
  workers: 2,
  use: {
    baseURL,
    locale: "bg-BG",
    serviceWorkers: "block",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", launchOptions: executablePath ? { executablePath } : {} },
    },
    ...(target === "local" ? [{ name: "firefox", use: { browserName: "firefox" as const } }] : []),
  ],
  webServer: existing
    ? []
    : {
        command: `npm run ${preview ? "preview" : "dev"} -- --host 127.0.0.1 --port ${port} --strictPort`,
        cwd: process.env.CHECK_ROOT || import.meta.dirname,
        url: local,
      },
});

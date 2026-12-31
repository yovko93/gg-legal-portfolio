import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fixtureRevision, releaseFixture } from "./fixture.ts";
import { prepareProduction } from "./prepare-production.ts";

const root = resolve(import.meta.dirname, "..");
const cli = (packagePath: string) => join(root, "node_modules", packagePath);
const env: NodeJS.ProcessEnv = {
  ...process.env,
  WRANGLER_SEND_METRICS: "false",
  CLOUDFLARE_CF_FETCH_ENABLED: "false",
};
for (const name of [
  "BASE_URL",
  "CLOUDFLARE_ENV",
  "PORTFOLIO_MAIL_MODE",
  "VITE_TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "RESEND_API_KEY",
  "INQUIRY_TO",
  "MAIL_FROM",
  "CLOUDFLARE_API_TOKEN",
]) {
  delete env[name];
}

function verify(target: "local" | "staging" | "production", cwd: string) {
  const config = JSON.parse(readFileSync(join(cwd, "dist/worker/wrangler.json"), "utf8"));
  const expectedMode = target === "local" ? "simulated" : "disabled";
  if (config.vars.APP_ENV !== target || config.vars.MAIL_MODE !== expectedMode) {
    throw new Error("Unexpected preview environment or mail mode");
  }
  if (target === "staging" && (config.workers_dev !== false || config.preview_urls !== false)) {
    throw new Error("Unexpected public staging route");
  }
  console.log("Checking the " + target + " build on loopback");
  // Each browser starts its own Worker. The tests exercise the real five-attempt loopback limit.
  const browsers = target === "local" ? ["chromium", "firefox"] : ["chromium"];
  for (const browser of browsers) {
    execFileSync(process.execPath, [cli("@playwright/test/cli.js"), "test", "--project=" + browser], {
      cwd: root,
      stdio: "inherit",
      env: { ...env, CHECK_BUILD: target, CHECK_ROOT: cwd },
    });
  }
}

// Keep the real content, local dist, .env files and Wrangler deployment pointer untouched.
// The temporary project resolves the clean install from its parent on Windows and Linux.
function checkNamedBuild(target: "staging" | "production") {
  const cwd = mkdtempSync(join(root, ".release-check-"));
  try {
    for (const item of [
      "index.html",
      "privacy",
      "public",
      "src",
      "shared",
      "worker",
      "build",
      "vite.config.ts",
      "package.json",
      "wrangler.jsonc",
      "tsconfig.base.json",
      "tsconfig.json",
      "tsconfig.tools.json",
    ]) {
      cpSync(join(root, item), join(cwd, item), { recursive: true });
    }
    const settings = join(cwd, "appsettings.json");
    if (target === "production") {
      writeFileSync(settings, JSON.stringify(releaseFixture()));
      prepareProduction(cwd, ["--mode=disabled"], { ...env, PORTFOLIO_REVISION: fixtureRevision });
    } else {
      cpSync(join(root, "appsettings.json"), settings);
      execFileSync(process.execPath, [cli("vite/bin/vite.js"), "build"], {
        cwd,
        stdio: "inherit",
        env: { ...env, CLOUDFLARE_ENV: target, VITE_TURNSTILE_SITE_KEY: "synthetic-widget" },
      });
    }
    verify(target, cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}

verify("local", root);
checkNamedBuild("staging");
checkNamedBuild("production");

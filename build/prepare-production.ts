import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { expectedMode, productionWorker } from "./production.ts";
import { parseSettings } from "./settings.ts";

const root = resolve(import.meta.dirname, "..");

export function prepareProduction(cwd: string, args: string[], environment = process.env) {
  const mode = expectedMode(args);
  const settings = parseSettings(JSON.parse(readFileSync(join(cwd, "appsettings.json"), "utf8")));
  const expected = productionWorker(settings, mode, environment.PORTFOLIO_REVISION);
  const env: NodeJS.ProcessEnv = {
    ...environment,
    WRANGLER_SEND_METRICS: "false",
    CLOUDFLARE_CF_FETCH_ENABLED: "false",
  };
  // No provider credentials are needed to build, inspect or package a candidate.
  for (const name of [
    "CLOUDFLARE_ENV",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_API_KEY",
    "CF_API_TOKEN",
    "CF_API_KEY",
    "TURNSTILE_SECRET_KEY",
    "RESEND_API_KEY",
    "INQUIRY_TO",
    "MAIL_FROM",
  ])
    delete env[name];
  execFileSync(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build"], {
    cwd,
    stdio: "inherit",
    env: { ...env, CLOUDFLARE_ENV: "production", PORTFOLIO_MAIL_MODE: mode },
  });

  // Inspect the flattened Worker actually packaged by Vite, including its asset binding.
  const path = "dist/worker/wrangler.json";
  const config = JSON.parse(readFileSync(join(cwd, path), "utf8"));
  if (
    config.name !== "gg-legal-portfolio" ||
    config.workers_dev !== false ||
    config.preview_urls !== false ||
    config.route ||
    !isDeepStrictEqual(config.routes, expected.routes) ||
    !isDeepStrictEqual(config.vars, expected.vars) ||
    !isDeepStrictEqual(config.secrets?.required, expected.secrets?.required) ||
    config.assets?.directory !== "../client" ||
    !isDeepStrictEqual(config.assets?.run_worker_first, ["/api/*"])
  )
    throw new Error("The generated deployment configuration does not match the production candidate.");
  const home = readFileSync(join(cwd, "dist/client/index.html"), "utf8");
  if (!home.includes(`data-direct-only="${mode === "disabled"}"`) || home.includes('id="test-notice"')) {
    throw new Error("The form does not match the production mail mode.");
  }

  execFileSync(
    process.execPath,
    [join(root, "node_modules/wrangler/bin/wrangler.js"), "deploy", "--config", path, "--dry-run"],
    { cwd, env, stdio: "inherit" },
  );
  console.log("Production dry run passed. No version was published.");
}

if (import.meta.main) {
  try {
    prepareProduction(root, process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Production preparation failed.");
    process.exitCode = 1;
  }
}

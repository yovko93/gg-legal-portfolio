import { resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, normalizePath } from "vite";
import { renderPage } from "./build/render.ts";
import { staticHeaders } from "./build/headers.ts";
import { productionSiteKey, productionWorker } from "./build/production.ts";
import { publicationOrigin, robots, sitemap } from "./build/search.ts";
import { readSettings } from "./build/settings.ts";

// Allow offline development without live request metadata.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";

let turnstileSiteKey = "";
let origin = "";
let mailEnabled = false;
let revision = "";
const target = process.env.CLOUDFLARE_ENV;
const localPreview = !target;

export default defineConfig({
  appType: "mpa",
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: [
            resolve(import.meta.dirname, "index.html"),
            resolve(import.meta.dirname, "privacy/index.html"),
          ],
        },
      },
    },
  },
  plugins: [
    {
      name: "portfolio-content",
      configResolved(config) {
        turnstileSiteKey = localPreview ? "" : (config.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? "");
        if (config.command === "build") {
          origin = publicationOrigin(readSettings(), target);
          if (origin) turnstileSiteKey = productionSiteKey(mailEnabled, turnstileSiteKey);
        }
      },
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.url?.split("?")[0] !== "/robots.txt") return next();
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
          response.end(robots(""));
        });
      },
      generateBundle() {
        if (this.environment.name !== "client") return;
        this.emitFile({ type: "asset", fileName: "_headers", source: staticHeaders(revision) });
        this.emitFile({ type: "asset", fileName: "robots.txt", source: robots(origin) });
        const xml = sitemap(origin);
        if (xml) this.emitFile({ type: "asset", fileName: "sitemap.xml", source: xml });
      },
      transformIndexHtml: {
        order: "post",
        handler(html, context) {
          // The Cloudflare dev server supplies an absolute file path. Vite builds use a URL path.
          const path = normalizePath(context.path).endsWith("/privacy/index.html") ? "/privacy/" : "/";
          return renderPage(html, readSettings(), {
            path,
            origin,
            turnstileSiteKey,
            localPreview,
            mailEnabled,
          });
        },
      },
    },
    cloudflare({
      config(worker) {
        if (target === "production") {
          const release = productionWorker(
            readSettings(),
            process.env.PORTFOLIO_MAIL_MODE,
            process.env.PORTFOLIO_REVISION,
          );
          revision = release.vars.RELEASE_SHA;
          mailEnabled = release.vars.MAIL_MODE === "resend";
          return release;
        }
        if (
          target === "staging" &&
          worker.vars?.ALLOWED_ORIGIN &&
          worker.vars.ALLOWED_ORIGIN === readSettings().seo.origin
        )
          throw new Error("Staging and production must have separate origins.");
        mailEnabled = worker.vars?.MAIL_MODE === "resend";
      },
      viteEnvironment: { name: "worker" },
      // Start each local dev or preview server with independent rate counters.
      persistState: false,
      inspectorPort: false,
      remoteBindings: false,
    }),
  ],
});

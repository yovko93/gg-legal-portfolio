import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { renderPage } from "./build/render.ts";
import { readSettings } from "./build/settings.ts";

// Allow offline development without live request metadata.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";

let turnstileSiteKey = "";
const localPreview = !process.env.CLOUDFLARE_ENV;

export default defineConfig({
  appType: "mpa",
  plugins: [
    {
      name: "portfolio-content",
      configResolved(config) {
        turnstileSiteKey = localPreview ? "" : config.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? "";
      },
      transformIndexHtml: {
        order: "post",
        handler(html) {
          return renderPage(html, readSettings(), turnstileSiteKey, localPreview);
        },
      },
    },
    cloudflare({
      viteEnvironment: { name: "worker" },
      // Start each local dev or preview server with independent rate counters.
      persistState: false,
      inspectorPort: false,
      remoteBindings: false,
    }),
  ],
});

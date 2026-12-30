import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { renderPage } from "./build/render.ts";
import { readSettings } from "./build/settings.ts";

// Allow offline development without live request metadata.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";

export default defineConfig({
  appType: "mpa",
  plugins: [
    {
      name: "portfolio-content",
      transformIndexHtml: {
        order: "post",
        handler(html) {
          return renderPage(html, readSettings());
        },
      },
    },
    cloudflare({
      viteEnvironment: { name: "worker" },
      inspectorPort: false,
      remoteBindings: false,
    }),
  ],
});

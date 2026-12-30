import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// M1 does not use live request metadata. Allow offline development.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";

export default defineConfig({
  appType: "mpa",
  plugins: [
    cloudflare({
      viteEnvironment: { name: "worker" },
      inspectorPort: false,
      remoteBindings: false,
    }),
  ],
});

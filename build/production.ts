import { publicationOrigin } from "./search.ts";
import type { Settings } from "./settings.ts";

export function expectedMode(args: string[]) {
  if (args.length === 1 && args[0] === "--mode=disabled") return "disabled";
  if (args.length === 1 && args[0] === "--mode=resend") return "resend";
  throw new Error("Specify exactly one expected mode, --mode=disabled or --mode=resend.");
}

// The canonical URL, API origin and Cloudflare Custom Domain share one source of truth.
// Contact-only releases must work even when a provider key was removed during an incident.
export function productionWorker(settings: Settings, mode = "disabled", revision = "") {
  const origin = publicationOrigin(settings, "production");
  if (mode !== "disabled" && mode !== "resend") throw new Error("Invalid production mail mode.");
  if (revision && !/^[0-9a-f]{40}$/.test(revision)) throw new Error("Invalid release commit.");
  return {
    routes: [{ pattern: new URL(origin).hostname, custom_domain: true as const }],
    vars: { APP_ENV: "production", MAIL_MODE: mode, ALLOWED_ORIGIN: origin, RELEASE_SHA: revision },
    ...(mode === "resend" && {
      secrets: { required: ["TURNSTILE_SECRET_KEY", "RESEND_API_KEY", "MAIL_FROM", "INQUIRY_TO"] },
    }),
  };
}

export function productionSiteKey(mailEnabled: boolean, key: string) {
  if (!mailEnabled) return "";
  if (!key || key === "synthetic-widget" || /^\dx0{10}/.test(key)) {
    throw new Error("A production Turnstile site key is required for delivery.");
  }
  return key;
}

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pagePolicy, securityHeaders } from "../shared/headers.ts";

export const themeScript = readFileSync(new URL("./theme-script.html", import.meta.url), "utf8");

// Hash only the trusted early theme script. Browsers normalize CRLF before checking CSP.
export function staticHeaders(revision = "") {
  const script = themeScript.replace(/\r\n?/g, "\n").match(/^<script>([^<]+)<\/script>\s*$/)?.[1];
  if (!script) throw new Error("Expected one inline theme script");
  const digest = createHash("sha256").update(script).digest("base64");
  const turnstile = "https://challenges.cloudflare.com";
  const policy = [
    pagePolicy,
    "connect-src 'self'",
    "form-action 'self'",
    `script-src 'self' 'sha256-${digest}' ${turnstile}`,
    `frame-src ${turnstile}`,
  ].join("; ");
  const headers = {
    ...securityHeaders,
    "Content-Security-Policy": policy,
    ...(revision && { "X-Portfolio-Revision": revision }),
  };
  return (
    "/*\n" +
    Object.entries(headers)
      .map(([name, value]) => `  ${name}: ${value}\n`)
      .join("")
  );
}

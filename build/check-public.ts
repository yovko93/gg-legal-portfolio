import { expectedMode } from "./production.ts";
import { publicationOrigin } from "./search.ts";
import { readSettings, type Settings } from "./settings.ts";

class CheckError extends Error {}

const assetTypes: Record<string, RegExp> = {
  js: /^(text|application)\/javascript$/,
  css: /^text\/css$/,
  webp: /^image\/webp$/,
  svg: /^image\/svg\+xml$/,
  woff: /^(font\/woff|application\/font-woff)$/,
};

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new CheckError(reason);
}

// Inspect the published HTML without executing scripts, using credentials or submitting a form.
export async function checkPublic(settings: Settings, args: string[], request: typeof fetch, revision = "") {
  const mode = expectedMode(args);
  const direct = mode === "disabled";
  const origin = publicationOrigin(settings, "production");
  const signal = AbortSignal.timeout(30_000);
  const assets = new Set<string>();

  async function get(path: string) {
    const response = await request(origin + path, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal,
    });
    check(response.status === 200 && !response.redirected, "Expected HTTP 200 without redirects.");
    if (revision && !path.startsWith("/assets/")) {
      check(response.headers.get("x-portfolio-revision") === revision, "Unexpected release commit.");
    }
    return response;
  }

  for (const path of ["/", "/privacy/"]) {
    const response = await get(path);
    check(response.headers.get("content-type")?.startsWith("text/html"), "Expected HTML.");
    const html = await response.text();
    check(
      html.includes(`<link rel="canonical" href="${origin + path}"`) &&
        !/noindex/i.test(response.headers.get("x-robots-tag") ?? "") &&
        !/noindex|Чернова за преглед|id="test-notice"|тестов режим|локален тест/i.test(html),
      `Check canonical, indexing and publication status on ${path}.`,
    );
    const email = settings.contact.email.replaceAll("&", "&amp;").replaceAll("'", "&#39;");
    check(html.includes(`href="mailto:${email}"`), "Expected the approved public email link.");
    if (path === "/") {
      const phone = settings.contact.phone.replace(/[ ()-]/g, "");
      check(
        html.includes(`href="tel:${phone}"`) && html.includes('href="/privacy/"'),
        "Check phone and privacy links.",
      );
      check(
        html.includes('<form id="request"') &&
          html.includes('data-local-preview="false"') &&
          html.includes(`data-direct-only="${direct}"`) &&
          html.includes('class="contact-notice"') === direct &&
          (direct || /data-sitekey="[^"]+"/.test(html)),
        "The inquiry form does not match the expected mode.",
      );
    } else {
      check(html.includes('id="notice"') && html.includes('href="/"'), "Check the privacy page.");
    }

    // Only fetch simple Vite asset names on this origin, never arbitrary links in a response.
    check(
      /<script\b[^>]* src="\/assets\/[\w-]+\.js"/.test(html) &&
        /<link rel="stylesheet"[^>]* href="\/assets\/[\w-]+\.css"/.test(html),
      `Missing local scripts or styles on ${path}.`,
    );
    for (const [, file] of html.matchAll(/(?:src|href)="(\/assets\/[\w-]+\.\w+)"/g)) assets.add(file!);
  }

  for (const file of assets) {
    const response = await get(file);
    const type = response.headers.get("content-type")?.split(";")[0];
    const expected = assetTypes[file.slice(file.lastIndexOf(".") + 1)];
    check(type && expected?.test(type) && (await response.arrayBuffer()).byteLength, "Invalid asset.");
  }
  const health = await get("/api/health");
  const result = await health.json();
  check(result?.status === "ok" && result.mailMode === mode, "Worker health or mail mode mismatch.");
}

if (import.meta.main) {
  try {
    await checkPublic(readSettings(), process.argv.slice(2), fetch, process.env.PORTFOLIO_REVISION);
    console.log("Public pages, assets, contacts and Worker mode passed. No inquiry was sent.");
  } catch (error) {
    // Parsing and network errors may include response data. Print only our own fixed diagnostics.
    console.error(
      error instanceof CheckError ? error.message : "Check production settings and HTTPS access.",
    );
    process.exitCode = 1;
  }
}

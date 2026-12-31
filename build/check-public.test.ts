import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { checkPublic } from "./check-public.ts";
import { releaseFixture } from "./fixture.ts";
import { renderPage } from "./render.ts";

const settings = releaseFixture();
const origin = settings.seo.origin;

function preview(mode: "disabled" | "resend" = "disabled") {
  const pages = new Map<string, Response>();
  const assets = new Set<string>();
  for (const path of ["/", "/privacy/"] as const) {
    const template = readFileSync(new URL(".." + path + "index.html", import.meta.url), "utf8");
    const html = renderPage(template, settings, {
      origin,
      path,
      mailEnabled: mode === "resend",
      turnstileSiteKey: "mock",
    })
      .replace("/src/style.css", "/assets/site.css")
      .replace(/<script type="module"[^]*?<\/script>/, '<script src="/assets/site.js"></script>');
    pages.set(path, new Response(html, { headers: { "content-type": "text/html" } }));
  }
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const { pathname, search, origin: host } = new URL(String(url));
    expect(host).toBe(origin);
    expect(search).toBe("");
    expect(options).toMatchObject({ method: "GET", credentials: "omit", redirect: "error" });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    if (pages.has(pathname)) return pages.get(pathname)!;
    if (pathname === "/api/health") return Response.json({ status: "ok", mailMode: mode });
    expect(pathname.startsWith("/assets/")).toBe(true);
    assets.add(pathname);
    const types: Record<string, string> = {
      js: "text/javascript",
      css: "text/css",
      webp: "image/webp",
      svg: "image/svg+xml",
      woff: "font/woff",
    };
    const type = types[pathname.split(".").at(-1)!]!;
    return new Response("mock", { headers: { "content-type": type } });
  });
  return { pages, request, assets };
}

describe("Signed-out public checks", () => {
  it("rejects a healthy response from the previous deployment", async () => {
    const { pages, request } = preview();
    const sha = "b".repeat(40);
    for (const page of pages.values()) page.headers.set("X-Portfolio-Revision", sha);
    pages.set(
      "/api/health",
      Response.json(
        { status: "ok", mailMode: "disabled" },
        {
          headers: { "X-Portfolio-Revision": "a".repeat(40) },
        },
      ),
    );
    await expect(checkPublic(settings, ["--mode=disabled"], request, sha)).rejects.toThrow("release commit");
  });

  it.each(["disabled", "resend"] as const)("checks %s mode using only signed-out GETs", async (mode) => {
    const { request, assets } = preview(mode);
    await checkPublic(settings, ["--mode=" + mode], request);
    expect(assets).toContain("/assets/georgi.webp");
    expect(assets).toContain("/assets/site.js");
    expect(request).toHaveBeenCalledTimes(assets.size + 3);
  });

  it("rejects unknown modes, URL overrides and unapproved content before network access", async () => {
    const { request } = preview();
    for (const args of [[], ["--mode=simulated"], ["--mode=resend", "https://other.invalid"]]) {
      await expect(checkPublic(settings, args, request)).rejects.toThrow("expected mode");
    }
    const draft = releaseFixture();
    draft.privacy.draft = true;
    await expect(checkPublic(draft, ["--mode=disabled"], request)).rejects.toThrow("privacy.draft");
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["/", 'href="tel:', "phone"],
    ["/", 'data-direct-only="true"', "inquiry form"],
    ["/", 'class="contact-notice"', "inquiry form"],
    ["/", "/assets/site.js", "local scripts"],
    ["/privacy/", 'rel="canonical"', "canonical"],
    ["/privacy/", "<title>", "indexing"],
  ] as const)("rejects an invalid %s page with a changed %s marker", async (path, marker, reason) => {
    const { pages, request } = preview();
    const html = (await pages.get(path)!.text()).replaceAll(marker, marker === "<title>" ? "noindex" : "");
    pages.set(path, new Response(html, { headers: { "content-type": "text/html" } }));
    await expect(checkPublic(settings, ["--mode=disabled"], request)).rejects.toThrow(reason);
  });

  it("rejects redirects, HTML served for JS and inconsistent Worker health", async () => {
    const { pages, request } = preview();
    pages.set("/", Response.redirect("https://other.invalid"));
    await expect(checkPublic(settings, ["--mode=disabled"], request)).rejects.toThrow("redirects");
    expect(request).toHaveBeenCalledOnce();
    const broken = preview();
    broken.pages.set("/assets/site.js", new Response("login", { headers: { "content-type": "text/html" } }));
    await expect(checkPublic(settings, ["--mode=disabled"], broken.request)).rejects.toThrow("Invalid asset");
    const stale = preview();
    stale.pages.set("/api/health", Response.json({ status: "ok", mailMode: "resend" }));
    await expect(checkPublic(settings, ["--mode=disabled"], stale.request)).rejects.toThrow("Worker health");
  });
});

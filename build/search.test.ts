import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderPage } from "./render.ts";
import { publicationOrigin, robots, sitemap } from "./search.ts";
import { releaseFixture } from "./fixture.ts";
import { parseSettings } from "./settings.ts";

const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const notice = readFileSync(new URL("../privacy/index.html", import.meta.url), "utf8");

describe("Privacy and search", () => {
  it("keeps module scripts external to avoid Vite's inline HTML proxy on Windows", () => {
    for (const template of [home, notice]) {
      const modules = template.match(/<script\b[^>]*\btype=["']module["'][^>]*>/gi) ?? [];
      expect(modules.length).toBeGreaterThan(0);
      for (const tag of modules) expect(tag).toMatch(/\ssrc=["']\//);
    }
  });

  it("renders a readable, escaped draft with no unapproved contact channel", () => {
    const data = releaseFixture();
    data.privacy.draft = true;
    data.privacy.sections[0]!.heading = "Условия & <script>test()</script>";
    data.profile.name = 'Ива "А"';
    const page = renderPage(notice, data, { path: "/privacy/" });
    expect(page).toContain("Чернова за преглед");
    expect(page).toContain("Разглежда ги Ива &quot;А&quot;.");
    expect(page).toContain("Условия &amp; &lt;script&gt;test()&lt;/script&gt;");
    expect(page).not.toContain("mailto:");
    expect(page).not.toContain("<script>test()");
    expect(page).not.toMatch(/\{\{\w+\}\}/);
    data.privacy.sections[0]!.paragraphs = [" "];
    expect(() => parseSettings(data)).toThrow("privacy.sections[0].paragraphs[0]");
  });

  it("never indexes local or staging output even with completed content", () => {
    const data = releaseFixture();
    for (const env of [undefined, "staging"]) {
      const origin = publicationOrigin(data, env);
      expect(origin).toBe("");
      expect(robots(origin)).not.toContain("Sitemap:");
      expect(sitemap(origin)).toBeUndefined();
      for (const html of [home, notice]) {
        const page = renderPage(html, data, { origin });
        expect(page).toContain('name="robots" content="noindex, nofollow"');
        expect(page).not.toMatch(/rel="canonical"|property="og:(?:url|image)"/);
      }
    }
  });

  it("keeps sample contacts and an unapproved privacy notice out of the named production build", () => {
    const data = releaseFixture();
    data.contact.email = "sample@EXAMPLE.COM";
    data.contact.phone = "+359 88X XXX XXX";
    data.contact.title = "Примерни контакти";
    data.privacy.draft = true;
    for (const value of [
      "",
      "https://site.example.org",
      "https://portfolio.test",
      "https://example.com:8443",
    ]) {
      data.seo.origin = value;
      expect(() => publicationOrigin(data, "production")).toThrow(
        "seo.origin, contact.email, contact.phone, contact.title, privacy.draft",
      );
    }
    const unfinished = releaseFixture();
    unfinished.privacy.draft = true;
    expect(() => publicationOrigin(unfinished, "production")).toThrow("privacy.draft");
    unfinished.privacy.draft = false;
    unfinished.privacy.sections[0]!.heading = "Как работи тестът";
    expect(() => publicationOrigin(unfinished, "production")).toThrow("privacy content");
  });

  it("rejects malformed or non-origin inputs before generating markup or XML", () => {
    const data = releaseFixture();
    for (const origin of [
      "x",
      "http://portfolio.bg",
      "https://127.0.0.1",
      "https://user@portfolio.bg",
      "https://portfolio.bg?x",
      "https://portfolio.bg/path",
      "https://portfolio.bg#abc",
      'https://portfolio.bg/"<tag>',
    ]) {
      data.seo.origin = origin;
      expect(() => parseSettings(data)).toThrow("seo.origin");
    }
  });

  it("uses the reviewed HTTPS origin for canonical, social and sitemap URLs", () => {
    const data = releaseFixture();
    const origin = publicationOrigin(data, "production");
    const xml = sitemap(origin)!;
    expect(robots(origin)).toContain("Sitemap: " + origin + "/sitemap.xml");
    expect(xml.match(/<loc>/g)).toHaveLength(2);
    for (const path of ["/", "/privacy/"] as const) {
      const page = renderPage(path === "/" ? home : notice, data, { path, origin });
      expect(page).toContain(`rel="canonical" href="${origin}${path}"`);
      expect(page).toContain(`property="og:url" content="${origin}${path}"`);
      expect(page).toContain(`property="og:image" content="${origin}/assets/documents.webp"`);
      expect(page).toContain('property="og:locale" content="bg_BG"');
      expect(page).toContain(`href="mailto:${data.contact.email}"`);
      expect(page).not.toMatch(/noindex|test-notice|Чернова за преглед|XXX|example\.com/);
      expect(xml).toContain(`<loc>${origin}${path}</loc>`);
    }
  });

  it("keeps the production form in direct contact mode until both mail and verification are configured", () => {
    const data = releaseFixture();
    const origin = publicationOrigin(data, "production");
    const withKey = { origin, turnstileSiteKey: "synthetic" };
    for (const options of [{ origin }, { origin, mailEnabled: true }, withKey]) {
      const page = renderPage(home, data, options);
      expect(page).toContain('data-direct-only="true"');
      expect(page).toContain("Изпращането през сайта е спряно.");
      expect(page).toContain("само да подготвите и копирате текста");
    }
    for (const options of [
      { localPreview: true },
      { turnstileSiteKey: "synthetic" },
      { ...withKey, mailEnabled: true },
    ]) {
      const page = renderPage(home, data, options);
      expect(page).toContain('data-direct-only="false"');
      expect(page).not.toContain('class="contact-notice"');
    }
  });
});

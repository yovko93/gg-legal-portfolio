import type { Locator } from "@playwright/test";
import { checkPublic } from "../build/check-public.ts";
import { fixtureRevision, releaseFixture } from "../build/fixture.ts";
import { expect, test } from "./fixtures";

const target = process.env.CHECK_BUILD;
const isPublic = target === "production";
const site = releaseFixture();
const challenge = "https://challenges.cloudflare.com";

async function checkContacts(section: Locator) {
  const mail = section.locator('[href^="mailto:"]');
  const phone = section.locator('[href^="tel:"]');
  await expect(mail).toBeVisible();
  await expect(mail).toHaveAttribute("href", "mailto:" + site.contact.email);
  await expect(phone).toBeVisible();
  await expect(phone).toHaveAttribute("href", "tel:" + site.contact.phone.replace(/[ ()-]/g, ""));
}

test("the built site serves both pages and all local assets with the expected policy", async ({
  page,
  request,
  baseURL,
}) => {
  const failures = new Set<string>();
  const problems: string[] = [];
  page.on("pageerror", () => problems.push("browser error"));
  page.on("requestfailed", (req) => failures.add(req.resourceType()));
  page.on("response", (res) => {
    if (res.status() >= 400) failures.add(res.request().resourceType());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      document.documentElement.dataset.blocked = event.effectiveDirective;
    });
  });
  for (const path of ["/", "/privacy/"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const headers = response!.headers();
    expect(headers["content-type"]).toContain("text/html");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["permissions-policy"]).toContain("camera=()");
    const rules = headers["content-security-policy"]!.split(/;\s*/);
    for (const rule of [
      "default-src 'none'",
      "frame-ancestors 'none'",
      "connect-src 'self'",
      "style-src 'self'",
      "frame-src " + challenge,
    ]) {
      expect(rules).toContain(rule);
    }
    expect(rules.find((rule) => rule.startsWith("script-src "))).toMatch(
      /^script-src 'self' 'sha256-[a-zA-Z0-9+/]{43}=' https:\/\/challenges\.cloudflare\.com$/,
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "bg");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("#theme-toggle")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(isPublic ? 0 : 1);
    if (isPublic) {
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site.seo.origin + path);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        "content",
        site.seo.origin + path,
      );
    } else {
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }
    const assets = await page.evaluate(async () => {
      await Promise.all(
        [...document.images].map((img) => {
          img.loading = "eager";
          return img.decode();
        }),
      );
      await document.fonts.ready;
      return [
        ...document.querySelectorAll(
          "link[rel=stylesheet], link[rel=icon], link[rel=preload], link[rel=modulepreload], script[src], img[src]",
        ),
      ].map((node) => node.getAttribute("href") || node.getAttribute("src") || "");
    });
    expect(assets.length).toBeGreaterThan(4);
    for (const asset of new Set(assets)) {
      const url = new URL(asset, baseURL);
      expect(url.origin === new URL(baseURL!).origin).toBe(true);
      expect(url.pathname).toMatch(/^\/assets\//);
      const downloaded = await request.get(url.pathname, { maxRedirects: 0 });
      expect(downloaded.status(), url.pathname).toBe(200);
      expect(downloaded.headers()["content-type"]).not.toContain("text/html");
    }
    expect(await page.locator("html").getAttribute("data-blocked")).toBeNull();
  }
  expect([...failures]).toEqual([]);
  expect(problems).toEqual([]);
});

test("Worker, missing pages and search rules reflect the selected build", async ({ request }) => {
  const health = await request.get("/api/health", { maxRedirects: 0 });
  expect(await health.json()).toEqual({
    status: "ok",
    mailMode: target === "local" ? "simulated" : "disabled",
  });
  expect(health.headers()["cache-control"]).toBe("no-store");
  expect(health.headers()["content-security-policy"]).toContain("default-src 'none'");
  const missing = await request.get("/missing", { maxRedirects: 0 });
  expect(missing.status()).toBe(404);
  expect(missing.headers()["x-robots-tag"]).toBe("noindex");
  expect(
    (await request.get("/assets/not-found.css", { maxRedirects: 0 })).headers()["content-type"],
  ).toContain("text/css");
  const rules = await (await request.get("/robots.txt", { maxRedirects: 0 })).text();
  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
  if (isPublic) {
    expect(rules).toContain("Sitemap: " + site.seo.origin + "/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml.match(/<loc>[^<]+<\/loc>/g)).toEqual([
      "<loc>" + site.seo.origin + "/</loc>",
      "<loc>" + site.seo.origin + "/privacy/</loc>",
    ]);
  } else {
    expect(rules).not.toContain("Sitemap:");
    expect(sitemap.status()).toBe(404);
  }
});

if (target === "staging" || isPublic) {
  test("disabled mail leaves direct contact in production and a mock challenge in staging", async ({
    page,
  }) => {
    let scripts = 0;
    let submissions = 0;
    await page.route("**/api/inquiries", (route) => {
      submissions++;
      return route.abort();
    });
    // Exercise script-src and frame-src at the real widget origin without leaving Playwright.
    await page.route(challenge + "/turnstile/v0/api.js?render=explicit", (route) => {
      scripts++;
      return route.fulfill({
        contentType: "application/javascript",
        body: `window.turnstile={
        render(host) {
          const frame = document.createElement('iframe');
          frame.src = '${challenge}/mock-challenge';
          host.append(frame);
          return "mock";
        },
        remove() {}
      };`,
      });
    });
    await page.route(challenge + "/mock-challenge", (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body: "<p>Проверка</p>" }),
    );
    await page.goto("/");
    await page.locator("#home [data-ask]").click();
    await page.locator("#choice").selectOption("contract");
    await page.locator("#name").fill("Тест");
    await page.locator("#email").fill("demo@example.org");
    await page.locator("#message").fill("Тест");
    await page.locator("#request button[type=submit]").click();
    await expect(page.locator("#review")).toBeVisible();
    expect(scripts).toBe(0);
    if (isPublic) {
      await expect(page.locator("#send")).toBeHidden();
      await expect(page.locator("#test-notice")).toHaveCount(0);
      await checkContacts(page.locator("#review .direct-contact"));
      await expect(page.locator("#copy-btn")).toBeVisible();
      await page.locator("#send").dispatchEvent("click");
      await expect(page.locator("#verification")).toBeHidden();
      expect(scripts).toBe(0);
    } else {
      await page.locator("#send").click();
      await expect(page.frameLocator("#challenge iframe").locator("p")).toHaveText("Проверка");
      expect(scripts).toBe(1);
      await page.locator("#cancel-challenge").click();
      await expect(page.locator("#send")).toBeFocused();
    }
    expect(submissions).toBe(0);
  });
}

if (isPublic) {
  test("the public smoke check works on actual built files with every request kept on loopback", async ({
    baseURL,
  }) => {
    await checkPublic(
      site,
      ["--mode=disabled"],
      (input, options) => {
        const url = new URL(String(input));
        expect(url.origin).toBe(site.seo.origin);
        expect(options?.method).toBe("GET");
        return fetch(baseURL + url.pathname, options);
      },
      fixtureRevision,
    );
  });

  for (const javaScriptEnabled of [false, true]) {
    test.describe("Direct contact with JavaScript " + (javaScriptEnabled ? "on" : "off"), () => {
      test.use({ javaScriptEnabled });

      test("visitors can call or email before typing on mobile and desktop", async ({ page }) => {
        for (const width of [320, 1440]) {
          await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
          await page.goto("/");
          const home = page.locator("#home .contact-notice");
          await expect(home).toContainText("Изпращането през сайта е спряно.");
          await checkContacts(home);
          await checkContacts(page.locator("#contact"));
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          if (!javaScriptEnabled) {
            await expect(page.locator("#home [data-ask]")).toBeHidden();
            continue;
          }
          if (width === 1440) await page.locator("#theme-toggle").click();
          await page.locator("#home [data-ask]").click();
          const draft = page.locator("#request .contact-notice");
          await expect(draft).toContainText("само да подготвите и копирате текста");
          await checkContacts(draft);
          expect(await page.locator("#draft").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        }
      });
    });
  }
}

import { expect, test } from "./fixtures";
import { readSettings } from "../build/settings.ts";

const { privacy, profile, contact: publicContact } = readSettings();

test.describe("Public pages without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("approved contact links work without JavaScript at mobile and desktop widths", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("#contact");
    const email = section.locator('[href^="mailto:"]');
    const phone = section.locator('[href^="tel:"]');
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
      await expect(email).toBeVisible();
      await expect(phone).toBeVisible();
      await expect(email).toHaveAttribute("href", "mailto:" + publicContact.email);
      await expect(phone).toHaveAttribute("href", "tel:" + publicContact.phone.replace(/[ ()-]/g, ""));
      await expect(email).toHaveText(publicContact.email);
      await expect(phone).toHaveText(publicContact.phone);
      expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });

  test("the contact section links to the full notice and both pages stay out of search", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const contact = page.locator("#contact .privacy-link");
    await expect(contact).toHaveAttribute("href", "/privacy/");
    await expect(contact).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const [notice] = await Promise.all([page.waitForEvent("popup"), contact.click()]);
    await expect(notice).toHaveURL(/\/privacy\/$/);
    await expect(notice).toHaveTitle(privacy.title + " | " + profile.name);
    await expect(notice.locator("html")).toHaveAttribute("lang", "bg");
    await expect(notice.locator("h1")).toHaveText(privacy.title);
    await expect(notice.locator("h2")).toHaveText(privacy.sections.map((s) => s.heading));
    await expect(notice.locator("#theme-toggle")).toBeHidden();
    await expect(notice.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(notice.locator('link[rel="canonical"]')).toHaveCount(0);
    const rules = await request.get("/robots.txt", { maxRedirects: 0 });
    expect(rules.status()).toBe(200);
    expect(await rules.text()).toBe("User-agent: *\nDisallow: /api/\n");
    expect((await request.get("/sitemap.xml", { maxRedirects: 0 })).status()).toBe(404);
  });

  test("unknown pages offer a way back while unknown API paths stay JSON", async ({ page, request }) => {
    const response = await page.goto("/missing/page");
    expect(response?.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Страницата не е намерена");
    await page.getByRole("link", { name: "Контакти" }).click();
    await expect(page).toHaveURL(/\/#contact$/);
    const api = await request.get("/api/missing", { maxRedirects: 0 });
    expect(api.status()).toBe(404);
    expect(await api.json()).toEqual({ error: "not_found" });
  });
});

for (const width of [320, 1440]) {
  test(
    "opening privacy from review preserves the original tab and its draft at " + width + "px",
    async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
      let unexpected = 0;
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(baseURL!).origin || url.pathname.startsWith("/api/")) {
          unexpected++;
          return route.abort();
        }
        return route.continue();
      });

      await page.goto("/");
      const theme = width === 320 ? "dark" : "light";
      if (theme === "dark") await page.locator("#theme-toggle").click();
      await page.locator("#home [data-ask]").click();
      const message = page.locator("#message");
      await expect(message).toHaveAccessibleDescription(
        "Опишете случая накратко. Не изпращайте ЕГН, номера на лични документи, здравни данни или поверителни материали.",
      );
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await page.locator("#choice").selectOption("contract");
      await page.locator("#name").fill("Тест");
      await page.locator("#email").fill("test@example.org");
      const submit = page.locator("#request button[type=submit]");
      await submit.click();
      await expect(message).toHaveAttribute("aria-describedby", "form-error privacy-hint");
      await message.fill("Примерен текст");
      await submit.click();

      const link = page.locator("#review .privacy-link");
      await expect(link).toHaveAccessibleName(/Поверителност.*нов раздел/);
      await link.focus();
      await page.keyboard.press("Tab");
      await expect(page.locator("#send")).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(link).toBeFocused();
      const [notice] = await Promise.all([page.waitForEvent("popup"), page.keyboard.press("Enter")]);
      await expect(notice).toHaveURL(/\/privacy\/$/);
      expect(await notice.evaluate(() => window.opener === null)).toBe(true);
      await expect(notice.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(notice.locator(".notice-index a")).toHaveCount(privacy.sections.length);
      await notice.locator(".notice-index a").first().press("Enter");
      await expect(notice.locator("h2").first()).toBeFocused();
      await notice.locator("#theme-toggle").press("Enter");
      await expect(notice.locator("html")).toHaveAttribute(
        "data-theme",
        theme === "light" ? "dark" : "light",
      );
      expect(await notice.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await notice.close();
      await expect(page.locator("#review")).toBeVisible();
      await page.locator("#edit").click();
      await expect(message).toHaveValue("Примерен текст");
      await expect(page.locator("#choice")).toHaveValue("contract");
      expect(unexpected).toBe(0);
    },
  );
}

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { readSettings } from "../build/settings.ts";

const settings = readSettings();
const { profile, hero, services, process: workflow, contact, faq, seo } = settings;
const visibleQuestions = faq.enabled ? faq.items.filter((item) => item.enabled) : [];

function withProfile(text: string) {
  const { name, profession } = profile;
  return text.replace(/\{(name|profession|professionLower)\}/g, (_, key) => {
    if (key === "name") return name;
    return key === "profession" ? profession : profession.toLocaleLowerCase("bg");
  });
}

async function checkLayout(page: Page) {
  const clipped = await page.evaluate(async () => {
    await document.fonts.ready;
    const width = document.documentElement.clientWidth;
    const controls = document.querySelectorAll(
      "h1, h2, a:not(.skip), button, summary, input, select, textarea",
    );
    const issues = [...controls]
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width && (rect.left < -1 || rect.right > width + 1);
      })
      .map((el) => el.id || el.className || el.tagName);
    if (document.documentElement.scrollWidth > width) issues.push("page");
    for (const dialog of document.querySelectorAll("dialog[open]")) {
      if (dialog.scrollWidth > dialog.clientWidth) issues.push(dialog.id);
    }
    return issues;
  });
  expect(clipped).toEqual([]);
}

test.describe("static content", () => {
  test.use({ javaScriptEnabled: false });

  test("the page includes public settings without client-side rendering", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(withProfile(seo.title));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      withProfile(seo.description),
    );
    await expect(page.locator("footer")).toHaveCount(0);
    await expect(page.locator(".brand")).toHaveCount(1);
    await expect(page.locator("header .brand b")).toHaveText(profile.name);
    await expect(page.locator("header .brand span")).toHaveText(profile.profession);
    await expect(page.locator('header nav a[href="#services"]')).toHaveText("Услуги");
    await expect(page.locator('header nav a[href="#process"]')).toHaveText(workflow.title);
    await expect(page.locator('header a[href="#contact"]')).toHaveText("Контакти");
    await expect(page.locator("#home .eyebrow")).toHaveText(hero.subtitle);
    await expect(page.locator("#headline")).toContainText(hero.title);
    await expect(page.locator("#headline > span")).toHaveText(hero.highlightedTitle);
    await expect(page.locator(".intro > p")).toHaveText(withProfile(hero.description));
    await expect(page.locator("#home [data-ask]")).toHaveText(hero.inquiryLabel);
    await expect(page.locator('#home a[href="#services"]')).toHaveText(hero.servicesLabel);
    await expect(page.locator("#service-title")).toHaveText(services.title);
    for (const [id, service] of Object.entries(services.items)) {
      const card = page.locator(`[data-service="${id}"]`);
      await expect(card.locator("strong")).toHaveText(service.name);
      await expect(card.locator("span:not(.more)")).toHaveText(service.summary);
      await expect(card.locator(".more")).toHaveText(services.exampleLabel);
    }
    await expect(page.locator("#process-title")).toHaveText(workflow.title);
    await expect(page.locator(".steps h3")).toHaveText(workflow.steps.map((step) => step.title));
    await expect(page.locator(".steps p")).toHaveText(workflow.steps.map((step) => step.description));
    await expect(page.locator("#process [data-ask]")).toHaveText(workflow.buttonLabel);
    await expect(page.locator("#contact-title")).toHaveText(contact.heading);
    await expect(page.locator("#contact-title + p")).toHaveText(contact.description);
    await expect(page.locator("#contact [data-ask]")).toHaveText(hero.inquiryLabel);
    await expect(page.locator(".samples h3")).toHaveText(contact.title);
    await expect(page.locator(".samples p")).toHaveText([contact.email, contact.phone]);
    await expect(page.locator('.samples a[href^="mailto:"]')).toHaveAttribute(
      "href",
      "mailto:" + contact.email,
    );
    if (!contact.phone.includes("X")) {
      await expect(page.locator('.samples a[href^="tel:"]')).toHaveAttribute(
        "href",
        "tel:" + contact.phone.replace(/[ ()-]/g, ""),
      );
    }
    await expect(page.locator("#faq")).toHaveCount(visibleQuestions.length ? 1 : 0);
    await expect(page.locator('a[href="#faq"]')).toHaveCount(visibleQuestions.length ? 1 : 0);
    if (visibleQuestions.length) {
      await expect(page.locator("#questions-title")).toHaveText(faq.title);
      await expect(page.locator("#faq summary")).toHaveText(visibleQuestions.map((item) => item.question));
      await expect(page.locator("#faq details p")).toHaveText(visibleQuestions.map((item) => item.answer));
    }
  });
});

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  test(`light and dark layouts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const root = page.locator("html");
    const toggle = page.locator("#theme-toggle");
    await expect(root).toHaveAttribute("data-theme", "light");
    const surface = await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(page.locator(".service-list button")).toHaveCount(4);
    await expect
      .poll(() => page.locator(".portrait").evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await checkLayout(page);
    await toggle.press("Enter");
    await expect(root).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).not.toHaveCSS("background-color", surface);
    await checkLayout(page);
    await page.reload();
    await expect(root).toHaveAttribute("data-theme", "dark");
    await toggle.click();
    await expect(root).toHaveAttribute("data-theme", "light");
  });
}

test("the full name and navigation fit just above the mobile menu breakpoint", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [901, 926, 948, 975, 976, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const fits = await page.locator("#head").evaluate((head) => {
      const links = head.querySelectorAll(".brand b, .brand span, nav a");
      const rect = (selector: string) => head.querySelector(selector)!.getBoundingClientRect();
      return (
        [...links].every((link) => {
          const range = document.createRange();
          range.selectNodeContents(link);
          return range.getClientRects().length <= 1;
        }) && rect("nav").right + 8 <= rect(".bar-actions").left
      );
    });
    expect(fits, "Header at " + width + "px").toBe(true);
  }
});

test("theme and dialogs still work with storage blocked at a compact desktop size", async ({ page }) => {
  // Match the effective CSS viewport of 1280 × 720 at 200% zoom.
  await page.setViewportSize({ width: 640, height: 360 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await page.locator("#theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator("#home [data-ask]").click();
  await expect(page.locator("#draft")).toBeVisible();
  await checkLayout(page);
});

test("mobile navigation restores focus, highlights the section and opens one FAQ at a time", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
  const menu = page.locator("#burger");
  await menu.press("Enter");
  await expect(page.locator('#nav a[href="#home"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.press("Enter");
  const target = visibleQuestions.length ? "#faq" : "#process";
  const link = page.locator(`#nav a[href="${target}"]`);
  await link.click();
  await expect(page).toHaveURL(new RegExp(target + "$"));
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(link).toHaveAttribute("aria-current", "location");
  const questions = page.locator("#faq details");
  await expect(questions).toHaveCount(visibleQuestions.length);
  for (let i = 0; i < Math.min(2, visibleQuestions.length); i++) {
    await questions.nth(i).locator("summary").press("Enter");
    await expect(questions.nth(i)).toHaveJSProperty("open", true);
    await expect(page.locator("#faq details[open]")).toHaveCount(1);
  }
});

test("each service opens its own example and preselects the matching inquiry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  for (const [id, service] of Object.entries(services.items)) {
    const card = page.locator(`[data-service="${id}"]`);
    await card.press("Enter");
    await expect(page.getByRole("dialog", { name: service.name })).toBeVisible();
    await expect(page.locator("#case")).toHaveText(`„${service.question}“`);
    await expect(page.locator("#result")).toHaveText(service.result);
    await expect(page.locator("#needed")).toHaveText(service.materials);
    await checkLayout(page);
    await page.locator("#about-request").press("Enter");
    await expect(page.locator("#choice")).toHaveValue(id);
    await expect(page.locator("#choice option:checked")).toHaveText(service.name);
    await expect(page.locator("#message")).toHaveAttribute("placeholder", service.tip);
    await checkLayout(page);
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
  }
});

test("draft errors, review, copy and edit stay local in the dark theme", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.locator("#theme-toggle").click();
  const writes: string[] = [];
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "GET" && !request.url().includes("/api/inquiries")) return route.fallback();
    writes.push(request.method());
    return route.abort();
  });
  // Use a private clipboard stub so test text never reaches the host clipboard.
  await page.evaluate(() => {
    let text = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          text = value;
        },
        readText: async () => text,
      },
    });
  });
  const opener = page.locator("#home [data-ask]");
  await opener.click();
  await page.locator("#choice").selectOption("contract");
  const review = page.locator("#request button[type=submit]");
  const email = page.locator("#email");
  for (const invalid of ["", "invalid"]) {
    await email.fill(invalid);
    await review.click();
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#form-error")).toContainText(/имейл/i);
  }
  await email.fill("preview@example.org");
  const message = page.locator("#message");
  await message.fill("Примерно описание");
  const name = page.locator("#name");
  await expect(name).toHaveAccessibleName("Име");
  await expect(name).toHaveJSProperty("required", true);
  for (const invalid of ["", "   "]) {
    await name.fill(invalid);
    await review.click();
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#form-error")).toHaveText("Въведете име.");
    await expect(page.locator("#review")).toBeHidden();
  }
  await name.fill("Тест Тестов");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await page.locator("#deadline").fill("2099-12-24");
  await message.fill("  ");
  await review.click();
  await expect(page.locator("#form-error")).toHaveText("Опишете накратко задачата.");
  const sample = "Тест " + Date.now();
  await message.fill(sample);
  await page.locator("#choice").selectOption("bidder");
  for (const id of ["email", "name", "deadline", "message"]) {
    await expect(page.locator("#" + id)).toHaveValue("");
  }
  await page.locator("#draft [data-close]").click();
  await opener.click();
  await page.locator("#choice").selectOption("contract");
  await expect(message).toHaveValue(sample);
  await expect(email).toHaveValue("preview@example.org");
  await expect(page.locator("#name")).toHaveValue("Тест Тестов");
  await expect(page.locator("#deadline")).toHaveValue("2099-12-24");
  await review.click();
  const preview = page.locator("#prepared");
  await expect(preview).toBeFocused();
  await expect(preview).toHaveJSProperty("readOnly", true);
  await expect(preview).toHaveValue(new RegExp(sample));
  const prepared = await preview.inputValue();
  expect(prepared).toContain(`Здравейте, ${profile.name},`);
  expect(prepared).toContain(services.items.contract.name);
  expect(prepared).toContain(services.items.contract.description);
  expect(prepared).toContain("preview@example.org");
  expect(prepared).toContain("Тест Тестов");
  expect(prepared).toContain("24.12.2099");
  await checkLayout(page);
  await page.locator("#copy-btn").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await preview.inputValue());
  await page.locator("#edit").click();
  await expect(message).toHaveValue(sample);
  await page.locator("#draft [data-close]").click();
  await expect(opener).toBeFocused();
  expect(writes).toEqual([]);
});

test("choosing a service keeps an unassigned message and a reload clears the draft", async ({ page }) => {
  await page.goto("/");
  const open = page.locator("#home [data-ask]");
  await open.click();
  const field = page.locator("#message");
  await field.fill("Примерно описание");
  await page.locator("#request button[type=submit]").click();
  await expect(page.locator("#form-error")).toHaveText("Изберете услуга.");
  await page.locator("#choice").selectOption("authority");
  await expect(field).toHaveValue("Примерно описание");
  await page.locator("#email").fill("reset@example.org");
  await page.locator("#name").fill("Тест");
  await page.locator("#deadline").fill("2099-12-24");
  await page.reload();
  await open.click();
  await page.locator("#choice").selectOption("authority");
  for (const id of ["email", "name", "deadline", "message"]) {
    await expect(page.locator("#" + id)).toHaveValue("");
  }
});

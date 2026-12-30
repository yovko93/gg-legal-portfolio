import { expect, test, type Page } from "@playwright/test";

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
  const faq = page.locator('#nav a[href="#faq"]');
  await faq.click();
  await expect(page).toHaveURL(/#faq$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(faq).toHaveAttribute("aria-current", "location");
  const questions = page.locator("#faq details");
  await questions.nth(0).locator("summary").press("Enter");
  await expect(questions.nth(0)).toHaveJSProperty("open", true);
  await questions.nth(1).locator("summary").press("Enter");
  await expect(questions.nth(1)).toHaveJSProperty("open", true);
  await expect(questions.nth(0)).toHaveJSProperty("open", false);
});

test("each service opens its own example and preselects the matching inquiry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const services = {
    appeal: ["Жалби", "общината"],
    contract: ["Договори", "сайт"],
    authority: ["За възложители", "компютри"],
    bidder: ["За участници", "училище"],
  } as const;
  for (const [id, [title, example]] of Object.entries(services)) {
    const card = page.locator(`[data-service="${id}"]`);
    await card.press("Enter");
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await expect(page.locator("#case")).toContainText(example);
    await checkLayout(page);
    await page.locator("#about-request").press("Enter");
    await expect(page.locator("#choice")).toHaveValue(id);
    await expect(page.locator("#choice option:checked")).toHaveText(title);
    await checkLayout(page);
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
  }
});

test("draft errors, review, copy and edit stay local in the dark theme", async ({ page }) => {
  await page.goto("/");
  await page.locator("#theme-toggle").click();
  const writes: string[] = [];
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "GET" && !request.url().includes("/api/inquiries")) return route.continue();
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
  const message = page.locator("#message");
  await message.fill("  ");
  const review = page.locator("#request button[type=submit]");
  await review.click();
  await expect(page.locator("#form-error")).toHaveText("Опишете накратко задачата.");
  const sample = "Тест " + Date.now();
  await message.fill(sample);
  await page.locator("#choice").selectOption("bidder");
  await expect(message).toHaveValue("");
  await page.locator("#choice").selectOption("contract");
  await expect(message).toHaveValue(sample);
  await review.click();
  const preview = page.locator("#prepared");
  await expect(preview).toBeFocused();
  await expect(preview).toHaveValue(new RegExp(sample));
  await expect(preview).toHaveValue(/Изготвяне на договор/);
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
  await page.reload();
  await open.click();
  await expect(field).toHaveValue("");
});

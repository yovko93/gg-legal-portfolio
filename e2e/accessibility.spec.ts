import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const axePath = fileURLToPath(import.meta.resolve("axe-core/axe.min.js"));
declare const axe: typeof import("axe-core");

async function checkContrast(page: Page, selector: string) {
  const result = await page.locator(selector).evaluate(async (root) => {
    await document.fonts.ready;
    const { passes, violations } = await axe.run(root, { runOnly: ["color-contrast"] });
    // Keep the DOM, generated inquiry and axe's HTML snippets inside the browser.
    return {
      checked: passes.some((rule) => rule.nodes.length > 0),
      failures: violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
    };
  });
  expect(result.failures, selector).toEqual([]);
  expect(result.checked, `No text contrast checks ran in ${selector}`).toBe(true);
}

async function checkFocus(page: Page, selector: string) {
  await expect
    .poll(
      () =>
        page.evaluate((target) => {
          const el = document.activeElement;
          if (!el?.matches(target) || !el.matches(":focus-visible")) return false;
          const style = getComputedStyle(el);
          const { left, top, width, height } = el.getBoundingClientRect();
          const hit = document.elementFromPoint(left + width / 2, top + height / 2);
          return (
            el.contains(hit) &&
            style.outlineStyle === "solid" &&
            parseFloat(style.outlineWidth) >= 2 &&
            style.outlineColor !== "rgba(0, 0, 0, 0)" &&
            style.outlineColor !== style.backgroundColor
          );
        }, selector),
      { message: `Expected a visible keyboard focus ring on ${selector}` },
    )
    .toBe(true);
}

test.use({ reducedMotion: "reduce" });

for (const viewport of [
  { width: 320, height: 568 },
  { width: 1440, height: 900 },
]) {
  for (const theme of ["light", "dark"]) {
    test(`focus and contrast across privacy and inquiry in ${theme} at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript({ path: axePath });
      await page.goto("/privacy/");
      await page.locator(".brand").press("Tab");
      await checkFocus(page, "#theme-toggle");
      // Explicitly save light too, so reverting to the default cannot mask a broken preference.
      await page.keyboard.press("Enter");
      if (theme === "light") await page.keyboard.press("Enter");
      expect(await page.evaluate(() => localStorage.getItem("gg-theme"))).toBe(theme);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.locator(".contact-link").press("Tab");
      await checkFocus(page, ".notice-index a");
      await checkContrast(page, "body");

      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await checkContrast(page, "body");
      await page.locator("#home [data-ask]").press("Enter");
      await checkFocus(page, "#choice");
      await checkContrast(page, "#draft");

      await page.locator("#choice").selectOption("contract");
      await page.evaluate(() => {
        const sample = crypto.randomUUID().slice(0, 8);
        document.querySelector<HTMLInputElement>("#email")!.value = sample + "@example.org";
        document.querySelector<HTMLInputElement>("#name")!.value = "Тест";
        document.querySelector<HTMLTextAreaElement>("#message")!.value = "Тест " + sample;
      });
      await page.locator("#request button[type=submit]").press("Enter");
      await checkFocus(page, "#prepared");
      await page.keyboard.press("Tab");
      await checkFocus(page, "#edit");
      await checkContrast(page, "#review");
    });
  }
}

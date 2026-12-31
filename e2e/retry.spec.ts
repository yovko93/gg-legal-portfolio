import { expect, test } from "@playwright/test";

test("an uncertain retry stops at expiry, keeps the draft and allows a changed inquiry", async ({ page }) => {
  const ids: string[] = [];
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile = {
        render(host, options) {
          const solve = () => options.callback(crypto.randomUUID());
          if (host.dataset.hold) {
            delete host.dataset.hold;
            host.textContent = "Widget";
            window.addEventListener("solve", solve, { once: true });
          } else queueMicrotask(solve);
          return "widget";
        },
        remove() {}
      };`,
    }),
  );
  await page.route("**/api/inquiries", (route) => {
    const body = route.request().postDataJSON();
    expect("startedAt" in body).toBe(false);
    ids.push(body.submissionId);
    return route.abort();
  });
  const start = Date.parse("2030-01-01T10:00:00Z");
  await page.clock.setFixedTime(new Date(start));
  await page.goto("/");
  const challenge = page.locator("#challenge");
  await challenge.evaluate((host) => host.setAttribute("data-sitekey", "synthetic"));
  await page.locator("#home [data-ask]").click();
  await page.locator("#choice").selectOption("contract");
  await page.locator("#email").fill("test@example.org");
  await page.locator("#name").fill("Ива");
  await page.locator("#message").fill("Тест");
  const review = page.locator("#request button[type=submit]");
  const send = page.locator("#send");
  await review.click();
  await send.click();
  await expect(page.locator("#send-error")).toBeVisible();

  await page.clock.setFixedTime(new Date(start + 86_370_000));
  await challenge.evaluate((host) => host.setAttribute("data-hold", "yes"));
  await send.click();
  await expect(challenge).toHaveText("Widget");
  await page.clock.setFixedTime(new Date(start + 86_400_000));
  await page.evaluate(() => window.dispatchEvent(new Event("solve")));
  await expect(page.locator("#failure-message")).toContainText("свържете се с мен");
  await expect(page.locator("#send-error .direct-contact")).toBeVisible();
  await expect(send).toBeHidden();
  await expect(page.locator("#copy-btn")).toBeEnabled();
  await page.locator("#edit").click();
  await expect(page.locator("#message")).toHaveValue("Тест");
  await review.click();
  await expect(send).toBeHidden();
  expect(ids).toHaveLength(1);

  await page.locator("#edit").click();
  await page.locator("#message").fill("Промяна");
  await review.click();
  await send.click();
  await expect(page.locator("#send-error")).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[1]).not.toBe(ids[0]);
});

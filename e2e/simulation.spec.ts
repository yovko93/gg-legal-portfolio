import { expect, test } from "./fixtures";

for (const width of [320, 1440]) {
  test("offline email simulation keeps the draft at " + width + "px", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!);
    expect(["127.0.0.1", "localhost", "[::1]"]).toContain(origin.hostname);
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    let calls = 0;
    let external = 0;
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin.origin) {
        external++;
        return route.abort();
      }
      if (url.pathname === "/api/inquiries") calls++;
      return route.continue();
    });

    await page.goto("/?view=local");
    if (width === 320) await page.locator("#theme-toggle").click();
    await page.locator("#home [data-ask]").click();
    await expect(page.locator("#test-notice")).toContainText("Локален тест");
    await page.locator("#choice").selectOption("contract");
    await page.locator("#name").fill("Тест");
    await page.locator("#email").fill("test@example.org");
    await page.locator("#message").fill("Примерен текст");
    await page.locator("#request button[type=submit]").click();
    expect(calls).toBe(0);
    const pending = page.waitForResponse("**/api/inquiries");
    await page.locator("#send").evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    const response = await pending;
    expect(response.status()).toBe(200);
    expect(await response.request().headerValue("origin")).toBe(origin.origin);
    expect(await response.request().headerValue("referer")).toBe(origin.origin + "/");
    expect(response.headers()["cache-control"]).toBe("no-store");
    const result = await response.json();
    expect(result).toEqual({ simulated: true, reference: expect.stringMatching(/^[A-F0-9]{8}$/) });
    const notice = page.locator("#simulation-result");
    await expect(notice).toBeFocused();
    await expect(notice).toContainText("Имейл не е изпратен.");
    await expect(notice).toContainText(result.reference);
    await expect(page.locator("#success")).toBeHidden();
    await expect(page.locator("#send")).toBeHidden();
    expect(await page.locator("#draft").evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(
      true,
    );
    await page.locator("#edit").click();
    await expect(notice).toBeHidden();
    await expect(page.locator("#message")).toHaveValue("Примерен текст");
    expect(calls).toBe(1);
    expect(external).toBe(0);
  });
}

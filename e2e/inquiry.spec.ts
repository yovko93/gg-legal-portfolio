import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { readSettings } from "../build/settings.ts";

const { contact } = readSettings();
const endpoint = "**/api/inquiries";
const turnstile = "https://challenges.cloudflare.com/**";
const preview = "#request button[type=submit]";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function accept(route: Route) {
  const reference = route.request().postDataJSON().submissionId.slice(0, 8).toUpperCase();
  return route.fulfill({ status: 202, json: { reference } });
}

// Exercise the real lazy loader without contacting Cloudflare or using a configured key.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.querySelector<HTMLElement>("#challenge")!.dataset.sitekey = "synthetic";
    });
  });
  await page.route(turnstile, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile = {
        render(host, options) {
          if (options.action !== "inquiry" || options.sitekey !== "synthetic") throw new Error();
          if (options.theme !== document.documentElement.dataset.theme || options.language !== "bg") throw new Error();
          if (options.size !== (host.clientWidth < 300 ? "compact" : "normal")) throw new Error();
          const mode = host.dataset.simulation;
          delete host.dataset.simulation;
          host.textContent = "Widget";
          const complete = () => options.callback(crypto.randomUUID());
          if (mode === "hold") window.addEventListener("solve", complete, { once: true });
          else if (mode === "expire") options["expired-callback"]();
          else queueMicrotask(complete);
          return "widget";
        },
        remove() {}
      };`,
    }),
  );
});

async function prepare(page: Page) {
  await page.goto("/");
  await page.locator("#home [data-ask]").click();
  await page.locator("#choice").selectOption("contract");
  await page.locator("#email").fill("draft@example.org");
  await page.locator("#name").fill("  Тест Тестов  ");
  await page.locator("#message").fill("Първи ред\nВтори ред");
  await page.locator(preview).click();
  await expect(page.locator("#send")).toHaveText("Изпрати запитването");
}

test("a pending send locks the draft and only the accepted service is cleared", async ({ page }) => {
  // Hold each request until the test explicitly releases it.
  const requests: Route[] = [];
  await page.route(endpoint, (route) => {
    requests.push(route);
  });
  await prepare(page);
  await page.locator("#edit").click();
  await page.locator("#choice").selectOption("appeal");
  await page.locator("#email").fill("appeal@example.org");
  await page.locator("#name").fill("Тест Илиев");
  await page.locator("#message").fill("Друга чернова");
  await page.locator("#choice").selectOption("contract");
  await page.locator(preview).click();

  const send = page.locator("#send");
  const close = page.locator("#draft [data-close]");
  await send.click();
  await expect.poll(() => requests.length).toBe(1);
  await expect(send).toHaveText("Изпращане…");
  await expect(page.locator("#review")).toBeFocused();
  for (const control of [send, close, page.locator("#edit")]) await expect(control).toBeDisabled();
  await send.dispatchEvent("click");
  await page.keyboard.press("Escape");
  await expect(page.locator("#draft")).toBeVisible();
  const first = requests[0]!.request();
  expect(first.method()).toBe("POST");
  expect(first.url()).toBe(new URL("/api/inquiries", page.url()).href);
  expect(first.headers()["content-type"]).toContain("application/json");
  const { turnstileToken: firstToken, ...body } = first.postDataJSON();
  expect(uuid.test(firstToken)).toBe(true);
  expect(body).toEqual({
    service: "contract",
    email: "draft@example.org",
    name: "Тест Тестов",
    message: "Първи ред\nВтори ред",
    submissionId: expect.stringMatching(uuid),
  });

  await requests[0]!.fulfill({ status: 503, json: { error: "inquiries_unavailable" } });
  await expect(send).toHaveText("Опитайте отново");
  expect(requests).toHaveLength(1);
  await send.click();
  await expect.poll(() => requests.length).toBe(2);
  const { turnstileToken: retryToken, ...retried } = requests[1]!.request().postDataJSON();
  expect(uuid.test(retryToken) && retryToken !== firstToken).toBe(true);
  expect(retried).toEqual(body);
  await requests[1]!.fulfill({ status: 503, json: {} });

  await page.locator("#edit").click();
  await page.locator("#name").fill("  Тест  ");
  await page.locator("#deadline").fill("2099-12-24");
  await page.locator(preview).click();
  await send.click();
  await expect.poll(() => requests.length).toBe(3);
  const { turnstileToken: editedToken, ...updated } = requests[2]!.request().postDataJSON();
  expect(uuid.test(editedToken) && ![firstToken, retryToken].includes(editedToken)).toBe(true);
  expect(updated).toEqual({
    ...body,
    name: "Тест",
    deadline: "2099-12-24",
    submissionId: expect.stringMatching(uuid),
  });
  expect(updated.submissionId).not.toBe(body.submissionId);
  await accept(requests[2]!);
  await expect(page.locator("#success")).toContainText(updated.submissionId.slice(0, 8).toUpperCase());
  await expect(page.locator("#success")).toBeVisible();
  await close.click();

  await page.locator('[data-service="contract"]').click();
  await page.locator("#about-request").click();
  for (const id of ["email", "name", "message", "deadline"]) {
    await expect(page.locator("#" + id)).toHaveValue("");
  }
  await page.locator("#choice").selectOption("appeal");
  await expect(page.locator("#message")).toHaveValue("Друга чернова");
  await expect(page.locator("#email")).toHaveValue("appeal@example.org");
  await expect(page.locator("#name")).toHaveValue("Тест Илиев");
  expect(requests).toHaveLength(3);
});

test("verification loads only on send and can recover from a blocked script and expiry", async ({ page }) => {
  let scripts = 0;
  let posts = 0;
  await page.route(turnstile, (route) => (++scripts === 1 ? route.abort() : route.fallback()));
  await page.route(endpoint, (route) => {
    posts++;
    return accept(route);
  });
  await prepare(page);
  expect(scripts).toBe(0);
  const send = page.locator("#send");
  const failure = page.locator("#send-error");
  await send.click();
  await expect(failure).toBeVisible();
  await expect(failure).toContainText(contact.email);
  expect(scripts).toBe(1);
  expect(posts).toBe(0);

  await page.locator("#challenge").evaluate((host) => host.setAttribute("data-simulation", "expire"));
  await send.click();
  await expect(failure).toBeVisible();
  await expect(page.locator("#prepared")).toHaveValue(/Първи ред/);
  expect(scripts).toBe(2);
  expect(posts).toBe(0);
  await send.click();
  await expect(page.locator("#success")).toContainText(/[A-F0-9]{8}/);
  expect(posts).toBe(1);
});

test("cancelling an interactive check ignores late completion and restores review", async ({ page }) => {
  let posts = 0;
  await page.route(endpoint, (route) => {
    posts++;
    return route.abort();
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem("gg-theme", "dark"));
  await prepare(page);
  const challenge = page.locator("#challenge");
  await challenge.evaluate((host) => host.setAttribute("data-simulation", "hold"));
  const send = page.locator("#send");
  await send.click();
  await expect(challenge).toHaveText("Widget");
  await expect(send).toBeDisabled();
  await page.locator("#cancel-challenge").press("Enter");
  await expect(send).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event("solve")));
  await expect(challenge).toBeEmpty();
  await expect(page.locator("#review")).toBeVisible();
  await expect(page.locator("#prepared")).toHaveValue(/Първи ред/);
  await expect(page.locator("#send-error")).toBeHidden();
  expect(posts).toBe(0);
});

test("a missing public key leaves the draft available without network activity", async ({ page }) => {
  const requests: string[] = [];
  const block = (route: Route) => {
    requests.push(route.request().method());
    return route.abort();
  };
  await page.route(turnstile, block);
  await page.route(endpoint, block);
  await prepare(page);
  await page.locator("#challenge").evaluate((host) => host.removeAttribute("data-sitekey"));
  await page.locator("#send").click();
  await expect(page.locator("#send-error")).toBeVisible();
  await expect(page.locator("#prepared")).toHaveValue(/Първи ред/);
  expect(requests).toEqual([]);
});

test("accepting a service restores the unassigned draft on the next generic inquiry", async ({ page }) => {
  await page.route(endpoint, accept);
  await page.goto("/");
  const open = page.locator("#home [data-ask]");
  const choice = page.locator("#choice");
  await open.click();
  await choice.selectOption("appeal");
  await page.locator("#email").fill("appeal@example.org");
  await page.locator("#name").fill("Тест Илиев");
  await page.locator("#message").fill("Чернова за жалба");
  await choice.selectOption("");
  const unassigned = {
    email: "unassigned@example.org",
    name: "Тест",
    message: "Чернова без избрана услуга",
    deadline: "2099-12-24",
  };
  for (const [id, value] of Object.entries(unassigned)) await page.locator("#" + id).fill(value);
  await choice.selectOption("appeal");
  await page.locator(preview).click();
  await expect(page.locator("#prepared")).toHaveValue(/Чернова за жалба/);
  await page.locator("#send").click();
  await page.locator("#done").click();
  await open.click();
  await expect(choice).toHaveValue("");
  for (const [id, value] of Object.entries(unassigned))
    await expect(page.locator("#" + id)).toHaveValue(value);
});

test("a rate limit and an offline retry preserve the same submission ID until acceptance", async ({
  page,
}) => {
  const ids: string[] = [];
  await page.route(endpoint, (route) => {
    ids.push(route.request().postDataJSON().submissionId);
    if (ids.length === 1) return route.fulfill({ status: 429, headers: { "Retry-After": "3" } });
    if (ids.length === 2) return route.abort("internetdisconnected");
    return accept(route);
  });
  await page.clock.install({ time: new Date("2030-01-01T09:00:00Z") });
  await prepare(page);
  await page.clock.pauseAt(new Date("2030-01-01T10:00:00Z"));
  const send = page.locator("#send");
  await send.click();
  await expect(send).toHaveText("Опитайте след 3 сек.");
  await page.clock.runFor(2000);
  await expect(send).toHaveText("Опитайте след 1 сек.");
  await expect(send).toBeDisabled();
  await send.dispatchEvent("click");
  await page.clock.runFor(1000);
  await expect(send).toBeEnabled();
  expect(ids).toEqual([expect.stringMatching(uuid)]);
  await send.click();
  await expect(page.locator("#failure-message")).toContainText("Не успяхме да потвърдим изпращането.");
  await expect(send).toHaveText("Опитайте отново");
  await send.click();
  await expect(page.locator("#success")).toContainText(ids[0]!.slice(0, 8).toUpperCase());
  expect(ids).toEqual([ids[0], ids[0], ids[0]]);
});

for (const stage of ["review", "verification"]) {
  test(`a deadline expiring during ${stage} requires correction before any POST`, async ({ page }) => {
    let requests = 0;
    await page.route(endpoint, (route) => {
      requests++;
      return route.abort();
    });
    await page.clock.setFixedTime(new Date("2028-06-30T20:59:59Z"));
    await prepare(page);
    await page.locator("#edit").click();
    const deadline = page.locator("#deadline");
    await deadline.fill("2028-06-30");
    await page.locator(preview).click();
    if (stage === "verification") {
      const challenge = page.locator("#challenge");
      await challenge.evaluate((host) => host.setAttribute("data-simulation", "hold"));
      await page.locator("#send").click();
      await expect(challenge).toHaveText("Widget");
    }
    await page.clock.setFixedTime(new Date("2028-06-30T21:00:00Z"));
    if (stage === "verification") await page.evaluate(() => window.dispatchEvent(new Event("solve")));
    else await page.locator("#send").click();
    await expect(deadline).toBeFocused();
    await expect(deadline).toHaveValue("2028-06-30");
    await expect(deadline).toHaveAttribute("min", "2028-07-01");
    await expect(page.locator("#form-error")).toHaveText("Изберете днешна или бъдеща дата.");
    await expect(page.locator("#message")).toHaveValue("Първи ред\nВтори ред");
    expect(requests).toBe(0);
  });
}

test("the local Worker refuses non-simulated mail and keeps contacts and the full draft available", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await prepare(page);
  // Never send a real test request to a remote preview or production service.
  expect(["127.0.0.1", "localhost", "[::1]"]).toContain(new URL(page.url()).hostname);
  await page.locator("#edit").click();
  await page.locator("#name").fill("Тест");
  await page.locator("#deadline").fill("2099-12-24");
  await page.locator(preview).click();
  const response = page.waitForResponse(endpoint);
  await page.locator("#send").click();
  expect((await response).status()).toBe(503);
  const error = page.locator("#send-error");
  await expect(error).toBeVisible();
  await expect(error.locator('a[href^="mailto:"]')).toHaveAttribute("href", "mailto:" + contact.email);
  await expect(error).toContainText(contact.phone);
  await expect(page.locator("#send")).toHaveText("Опитайте отново");
  await page.locator("#edit").click();
  await expect(page.locator("#message")).toHaveValue("Първи ред\nВтори ред");
  await expect(page.locator("#name")).toHaveValue("Тест");
  await expect(page.locator("#email")).toHaveValue("draft@example.org");
  await expect(page.locator("#deadline")).toHaveValue("2099-12-24");
});

for (const status of [200, 202]) {
  test(`unconfirmed response (${status}) cannot clear a draft`, async ({ page }) => {
    const json = status === 202 ? {} : { reference: "GG-12345" };
    await page.route(endpoint, (route) => route.fulfill({ status, json }));
    await prepare(page);
    await page.locator("#send").click();
    await expect(page.locator("#send-error")).toBeVisible();
    await expect(page.locator("#success")).toBeHidden();
    await page.locator("#edit").click();
    await expect(page.locator("#message")).toHaveValue("Първи ред\nВтори ред");
  });
}

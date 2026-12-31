import { expect, test, type Page, type Route } from "@playwright/test";
import { readSettings } from "../build/settings.ts";

const { contact } = readSettings();
const endpoint = "**/api/inquiries";
const preview = "#request button[type=submit]";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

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
  const body = first.postDataJSON();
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
  expect(requests[1]!.request().postDataJSON()).toEqual(body);
  await requests[1]!.fulfill({ status: 503, json: {} });

  await page.locator("#edit").click();
  await page.locator("#name").fill("  Тест  ");
  await page.locator("#deadline").fill("2099-12-24");
  await page.locator(preview).click();
  await send.click();
  await expect.poll(() => requests.length).toBe(3);
  const updated = requests[2]!.request().postDataJSON();
  expect(updated).toEqual({
    ...body,
    name: "Тест",
    deadline: "2099-12-24",
    submissionId: expect.stringMatching(uuid),
  });
  expect(updated.submissionId).not.toBe(body.submissionId);
  await requests[2]!.fulfill({ status: 202, json: { reference: "GG-12345" } });
  await expect(page.locator("#success")).toContainText("GG-12345");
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

test("accepting a service restores the unassigned draft on the next generic inquiry", async ({ page }) => {
  await page.route(endpoint, (route) => route.fulfill({ status: 202, json: { reference: "GG-23456" } }));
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
    return route.fulfill({ status: 202, json: { reference: "GG-34567" } });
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
  await expect(page.locator("#success")).toContainText("GG-34567");
  expect(ids).toEqual([ids[0], ids[0], ids[0]]);
});

test("a deadline that passed during review requires correction before any POST", async ({ page }) => {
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
  await page.clock.setFixedTime(new Date("2028-06-30T21:00:00Z"));
  await page.locator("#send").click();
  await expect(deadline).toBeFocused();
  await expect(deadline).toHaveValue("2028-06-30");
  await expect(deadline).toHaveAttribute("min", "2028-07-01");
  await expect(page.locator("#form-error")).toHaveText("Изберете днешна или бъдеща дата.");
  await expect(page.locator("#message")).toHaveValue("Първи ред\nВтори ред");
  expect(requests).toBe(0);
});

test("the local Worker returns 503 and keeps both direct contacts and the full draft available", async ({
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

import { expect, test as base } from "@playwright/test";

// Tests may fulfil a provider request in memory. An unhandled request must stay local,
// including requests from popups. Never include a URL, query or payload in diagnostics.
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    let blocked = 0;
    await context.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      blocked++;
      return route.abort();
    });
    await use(context);
    expect(blocked, "Unmocked off-site requests").toBe(0);
  },
});
export { expect };

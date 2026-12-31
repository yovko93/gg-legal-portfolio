import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const origin = "https://portfolio.example";

describe("Worker routes", () => {
  it.each(["/api/health", "/api/inquiries", "/api/missing", "/missing"])(
    "sets defensive headers on Worker responses at %s",
    async (path) => {
      const { headers } = await exports.default.fetch(origin + path);
      expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(headers.get("X-Frame-Options")).toBe("DENY");
      expect(headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(headers.get("X-Robots-Tag")).toBe("noindex");
      const policy = headers.get("Content-Security-Policy");
      expect(policy).toContain("default-src 'none'");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).not.toMatch(/unsafe-|challenges\.cloudflare\.com/);
    },
  );
  it("reports local health without exposing configuration secrets", async () => {
    const response = await exports.default.fetch(origin + "/api/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok", mailMode: "simulated" });
  });

  it("reports supported methods for the health route", async () => {
    const response = await exports.default.fetch(origin + "/api/health", { method: "POST" });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
  });

  it("requires POST and an explicit same-origin browser request", async () => {
    const url = "http://localhost:5173/api/inquiries";
    const get = await exports.default.fetch(url);
    expect(get.status).toBe(405);
    expect(get.headers.get("Allow")).toBe("POST");
    const missing = await exports.default.fetch(url, { method: "POST" });
    expect(missing.status).toBe(403);
    expect(missing.headers.has("Access-Control-Allow-Origin")).toBe(false);
  });

  it("validates a loopback request without enabling delivery", async () => {
    const local = "http://localhost:5173";
    const response = await exports.default.fetch(local + "/api/inquiries", {
      method: "POST",
      headers: { Origin: local, "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "appeal",
        email: "test@example.org",
        name: "Ива",
        message: "Тест",
        submissionId: crypto.randomUUID(),
        turnstileToken: crypto.randomUUID(),
      }),
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "inquiries_unavailable", reference: expect.any(String) });
  });

  it("returns JSON for unknown API routes", async () => {
    const response = await exports.default.fetch(origin + "/api/missing");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("keeps the JSON content type for HEAD on an unknown API route", async () => {
    const response = await exports.default.fetch(origin + "/api/missing", { method: "HEAD" });
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.text()).toBe("");
  });

  it("offers navigation on a Bulgarian 404 page without reflecting the requested URL", async () => {
    const response = await exports.default.fetch(origin + "/nested/missing?foo=bar");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    const html = await response.text();
    expect(html).toContain('<html lang="bg">');
    expect(html).toContain("<h1>Страницата не е намерена</h1>");
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/#contact"');
    expect(html).not.toMatch(/<script|nested|foo=bar/);
  });

  it("returns 404 headers without a body for HEAD on an unknown page", async () => {
    const response = await exports.default.fetch(origin + "/missing", { method: "HEAD" });
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await response.text()).toBe("");
  });
});

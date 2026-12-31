import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const origin = "https://portfolio.example";

describe("Worker routes", () => {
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
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("returns a real 404 for an unknown page", async () => {
    const response = await exports.default.fetch(origin + "/missing");
    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toContain("text/plain");
  });
});

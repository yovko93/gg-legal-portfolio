import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const origin = "https://portfolio.example";

describe("M1 Worker", () => {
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

  it("never acknowledges a visitor inquiry before email is connected", async () => {
    const response = await exports.default.fetch(origin + "/api/inquiries", {
      method: "POST",
      body: JSON.stringify({ message: "Synthetic test" }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "inquiries_unavailable" });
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

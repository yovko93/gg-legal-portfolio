import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "../worker/turnstile";

const hostname = "portfolio.example";
const verified = { success: true, hostname, action: "inquiry", "error-codes": [] };
const unavailable = /^Turnstile verification unavailable$/;

function verify(reply: typeof fetch, signal = new AbortController().signal) {
  vi.stubGlobal("fetch", reply);
  return verifyTurnstile(crypto.randomUUID(), crypto.randomUUID(), hostname, signal);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Turnstile Siteverify", () => {
  it("sends only the secret and challenge token to the fixed endpoint under the caller's deadline", async () => {
    const secret = crypto.randomUUID();
    const token = crypto.randomUUID();
    const { signal } = new AbortController();
    const reply: typeof fetch = async (url, init) => {
      expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
      expect(init?.method).toBe("POST");
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBe(signal);
      expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
      const body = JSON.parse(String(init?.body));
      expect(Object.keys(body).sort()).toEqual(["response", "secret"]);
      expect(body.response === token && body.secret === secret).toBe(true);
      return Response.json(verified);
    };
    vi.stubGlobal("fetch", reply);
    expect(await verifyTurnstile(token, secret, hostname, signal)).toBe(true);
  });

  it("requires the exact hostname and action and rejects invalid, expired or reused tokens", async () => {
    for (const result of [
      { ...verified, hostname: "other." + hostname },
      { ...verified, action: "login" },
      { success: true, hostname },
      { success: false, "error-codes": ["invalid-input-response"] },
      { success: false, "error-codes": ["timeout-or-duplicate"] },
    ]) {
      expect(await verify(async () => Response.json(result))).toBe(false);
    }
  });

  it("keeps upstream errors and malformed replies separate from challenge rejection", async () => {
    for (const response of [
      Response.json(verified, { status: 503 }),
      Response.json({ ...verified, success: "true" }),
      Response.json({ ...verified, hostname: null }),
      Response.json({ ...verified, action: 123 }),
      Response.json({ ...verified, "error-codes": ["internal-error"] }),
      Response.json({ success: false, "error-codes": ["invalid-input-secret"] }),
      Response.json({ success: false, "error-codes": ["internal-error", "invalid-input-response"] }),
      Response.json(null),
      new Response("invalid JSON"),
    ]) {
      await expect(verify(async () => response)).rejects.toThrow(unavailable);
    }
    await expect(
      verify(async () => {
        throw new Error("transport details");
      }),
    ).rejects.toThrow(unavailable);
  });

  it("avoids a request for missing configuration or an elapsed deadline and discards late results", async () => {
    const controller = new AbortController();
    const reply = vi.fn(async () => Response.json(verified));
    vi.stubGlobal("fetch", reply);
    await expect(verifyTurnstile(crypto.randomUUID(), "", hostname, controller.signal)).rejects.toThrow(
      unavailable,
    );
    controller.abort();
    await expect(verify(reply, controller.signal)).rejects.toThrow(unavailable);
    expect(reply).not.toHaveBeenCalled();

    const pending = new AbortController();
    const lateReply = async () => {
      pending.abort();
      return Response.json(verified);
    };
    await expect(verify(lateReply, pending.signal)).rejects.toThrow(unavailable);
  });
});

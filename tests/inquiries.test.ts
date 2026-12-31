import { env as bindings } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleInquiry, type InquiryEmailService } from "../worker/inquiries";

const origin = "https://portfolio.example";
const hostname = "portfolio.example";
const source = "192.0.2.1";
const accepted = { success: true, action: "inquiry", hostname };

function post(changes = {}, target = origin) {
  return new Request(target + "/api/inquiries", {
    method: "POST",
    headers: {
      Origin: target,
      "Content-Type": "application/json",
      "CF-Connecting-IP": source,
      "X-Forwarded-For": "192.0.2.2",
    },
    body: JSON.stringify({
      service: "contract",
      name: " Ива ",
      email: " test@example.org ",
      message: " Тест ",
      submissionId: crypto.randomUUID(),
      turnstileToken: crypto.randomUUID(),
      ...changes,
    }),
  });
}

function setup() {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  const limit = vi.fn<RateLimit["limit"]>().mockResolvedValue({ success: true });
  const env = {
    APP_ENV: "staging" as const,
    ALLOWED_ORIGIN: origin,
    TURNSTILE_SECRET_KEY: crypto.randomUUID(),
    INQUIRY_LIMIT: { limit },
  };
  const verify = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(accepted));
  vi.stubGlobal("fetch", verify);
  const send = vi.fn<InquiryEmailService["send"]>().mockResolvedValue({ messageId: crypto.randomUUID() });
  const submit = (request = post()) => handleInquiry(request, env, { send });
  return { log, limit, env, verify, send, submit };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Inquiry protections", () => {
  it("requires the configured HTTPS origin even when the caller uses a matching alternate host", async () => {
    const { env, limit, verify, send, submit } = setup();
    for (const header of ["null", origin + ".other.example", origin + ":8443", origin + "/x"]) {
      const request = post();
      request.headers.set("Origin", header);
      expect((await submit(request)).status).toBe(403);
      expect(request.bodyUsed).toBe(false);
    }
    expect((await submit(post({}, "https://other.example"))).status).toBe(403);
    env.ALLOWED_ORIGIN = "http://portfolio.example";
    expect((await submit(post({}, env.ALLOWED_ORIGIN))).status).toBe(403);
    env.ALLOWED_ORIGIN = "";
    expect((await submit()).status).toBe(503);
    expect(limit).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("uses only the trusted edge IP, throttling before reading the body or contacting providers", async () => {
    const { limit, submit, send, verify } = setup();
    const missing = post();
    missing.headers.delete("CF-Connecting-IP");
    expect((await submit(missing)).status).toBe(503);
    expect(limit).not.toHaveBeenCalled();
    limit.mockResolvedValueOnce({ success: false }).mockRejectedValueOnce(new Error("Unavailable"));
    const request = post();
    const response = await submit(request);
    expect(limit).toHaveBeenCalledWith({ key: source });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(request.bodyUsed).toBe(false);
    expect((await submit()).status).toBe(503);
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("isolates local development from both providers even when credentials are present", async () => {
    const { env, verify, send } = setup();
    const local = { ...env, APP_ENV: "local" as const };
    const request = post({}, "http://127.0.0.1:5173");
    const response = await handleInquiry(request, local, { send });
    expect(response.status).toBe(503);
    expect((await handleInquiry(post(), local, { send })).status).toBe(403);
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("blocks a sixth attempt with the configured binding and keeps other sources independent", async () => {
    const { env, verify, send } = setup();
    const config = { ...env, INQUIRY_LIMIT: bindings.INQUIRY_LIMIT };
    const attempt = (ip: string) => {
      const request = post({ name: "" });
      request.headers.set("CF-Connecting-IP", ip);
      return handleInquiry(request, config, { send });
    };
    for (let i = 0; i < 5; i++) expect((await attempt(source)).status).toBe(422);
    expect((await attempt(source)).status).toBe(429);
    expect((await attempt("192.0.2.3")).status).toBe(422);
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("never verifies malformed inquiries, or sends without a configured secret and adapter", async () => {
    const { env, submit, send, verify } = setup();
    for (const fields of [{ name: " " }, { to: "other@example.org" }, { turnstileToken: "" }]) {
      const response = await submit(post(fields));
      expect(response.status).toBe(422);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    const unsupported = post();
    unsupported.headers.set("Content-Type", "text/plain");
    expect((await submit(unsupported)).status).toBe(415);
    const oversized = post({ message: "а".repeat(17_000) });
    expect((await submit(oversized)).status).toBe(413);
    expect((await handleInquiry(post(), { ...env, TURNSTILE_SECRET_KEY: "" }, { send })).status).toBe(503);
    expect(verify).not.toHaveBeenCalled();
    expect((await handleInquiry(post(), env)).status).toBe(503);
    expect(verify).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it("stops on an expired, wrong-host or wrong-action challenge and on verification outages", async () => {
    const { submit, send, verify } = setup();
    for (const result of [
      { success: false, "error-codes": ["timeout-or-duplicate"] },
      { ...accepted, hostname: "other.example" },
      { ...accepted, action: "other" },
    ]) {
      verify.mockResolvedValueOnce(Response.json(result));
      expect((await submit()).status).toBe(403);
    }
    verify.mockRejectedValueOnce(new Error("Service offline"));
    expect((await submit()).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends only normalized fields after verification and reports only an opaque reference", async () => {
    const { submit, send, verify, log } = setup();
    const submissionId = crypto.randomUUID();
    const response = await submit(post({ submissionId, deadline: "2099-12-31" }));
    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(verify).toHaveBeenCalledBefore(send);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toEqual({
      service: "contract",
      name: "Ива",
      email: "test@example.org",
      message: "Тест",
      deadline: "2099-12-31",
      submissionId,
    });
    const body = await response.json<{ reference: string }>();
    expect(body).toEqual({ reference: expect.stringMatching(/^[a-f0-9-]{36}$/) });
    expect(body.reference).not.toBe(submissionId);
    expect(log.mock.calls).toEqual([
      [{ reference: body.reference, outcome: "accepted", durationMs: expect.any(Number) }],
    ]);
  });

  it("never exposes provider failures or acknowledges an invalid receipt", async () => {
    const { submit, send, log } = setup();
    send
      .mockRejectedValueOnce(new Error("Private provider response"))
      .mockResolvedValueOnce({ messageId: " " });
    for (let i = 0; i < 2; i++) {
      const response = await submit();
      expect(response.status).toBe(503);
      const body = await response.json<{ reference: string }>();
      expect(body).toEqual({ reference: expect.any(String), error: "submission_unconfirmed" });
      expect(log.mock.calls[i]).toEqual([
        { reference: body.reference, outcome: "submission_unconfirmed", durationMs: expect.any(Number) },
      ]);
    }
  });

  it("aborts stalled verification and never sends after a late success", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { submit, verify, send } = setup();
    let finish!: (response: Response) => void;
    verify.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const result = submit();
    await vi.advanceTimersByTimeAsync(4_001);
    expect((await result).status).toBe(503);
    expect(verify.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    finish(Response.json(accepted));
    await vi.advanceTimersByTimeAsync(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("bounds a stalled send and never retries it automatically", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { submit, send } = setup();
    send.mockReturnValueOnce(new Promise(() => {}));
    const result = submit();
    await vi.advanceTimersByTimeAsync(5_001);
    expect((await result).status).toBe(503);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[1].aborted).toBe(true);
  });
});

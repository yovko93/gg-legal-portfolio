import { env as bindings } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewPrefix } from "../shared/inquiry";
import { handleInquiry, inquiryMode, type InquiryEmailService } from "../worker/inquiries";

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
    MAIL_MODE: "resend",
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

function mailSettings() {
  return {
    MAIL_FROM: "forms@notify.example.org",
    INQUIRY_TO: "office@example.org",
    RESEND_API_KEY: crypto.randomUUID(),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Inquiry protections", () => {
  it("reports live mode only for the configured HTTPS host and complete bindings without a network call", () => {
    const { env, verify } = setup();
    const config = { ...env, ...mailSettings(), APP_ENV: "production" as const };
    const url = new URL(origin);
    expect(inquiryMode(config, url)).toBe("resend");
    expect(inquiryMode(config, new URL("https://other.example"))).toBeUndefined();
    expect(inquiryMode({ ...config, MAIL_MODE: "disabled" }, url)).toBe("disabled");
    for (const key of [
      "ALLOWED_ORIGIN",
      "RESEND_API_KEY",
      "TURNSTILE_SECRET_KEY",
      "MAIL_FROM",
      "INQUIRY_TO",
      "MAIL_MODE",
    ]) {
      expect(inquiryMode({ ...config, [key]: "" }, url)).toBeUndefined();
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it("rejects a stale production form before reading any fields or invoking external services", async () => {
    const { env, limit, verify, send } = setup();
    const request = post();
    const config = { ...env, ...mailSettings(), APP_ENV: "production" as const, MAIL_MODE: "disabled" };
    const response = await handleInquiry(request, config, { send });
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "inquiries_unavailable", reference: expect.any(String) });
    expect(request.bodyUsed).toBe(false);
    expect(limit).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("emits redacted production warnings for service failures only", async () => {
    const { env, verify, log } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const config = { ...env, ...mailSettings(), APP_ENV: "production" as const };
    await handleInquiry(post({ name: "" }), config);
    await handleInquiry(post(), { ...config, MAIL_MODE: "disabled" });
    expect(log).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
    verify
      .mockResolvedValueOnce(Response.json(accepted))
      .mockResolvedValueOnce(Response.json({ details: "Private provider data" }, { status: 429 }))
      .mockRejectedValueOnce(new Error("Private diagnostic"));
    for (const outcome of ["mail_quota", "submission_unconfirmed"]) {
      const response = await handleInquiry(post(), config);
      expect(response.status).toBe(503);
      const body = await response.json<{ reference: string }>();
      expect(warn.mock.calls.at(-1)).toEqual([
        { reference: body.reference, outcome, durationMs: expect.any(Number) },
      ]);
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });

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

  it("only simulates on loopback, without contacting providers or acknowledging real acceptance", async () => {
    const { env, verify, send, log } = setup();
    const remote = { ...env, ...mailSettings() };
    const local = { ...remote, APP_ENV: "local" as const, MAIL_MODE: "simulated" };
    const target = "http://localhost:5173";
    const submissionId = crypto.randomUUID();
    const data = { submissionId, turnstileToken: previewPrefix + crypto.randomUUID() };
    const reference = submissionId.slice(0, 8).toUpperCase();
    const response = await handleInquiry(post(data, target), local, { send });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ simulated: true, reference });
    expect(log.mock.calls[0]).toEqual([{ reference, outcome: "simulated", durationMs: expect.any(Number) }]);
    expect((await handleInquiry(post(data), local)).status).toBe(403);
    expect((await handleInquiry(post(data), remote)).status).toBe(403);
    expect((await handleInquiry(post({ ...data, name: " " }, target), local)).status).toBe(422);
    expect((await handleInquiry(post({ turnstileToken: previewPrefix }, target), local)).status).toBe(403);
    expect((await handleInquiry(post(data, target), { ...local, MAIL_MODE: "resend" })).status).toBe(503);
    expect(verify).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("fails closed on disabled mail or invalid server-only routing, even with other settings present", async () => {
    const { env, verify } = setup();
    for (const change of [
      { MAIL_MODE: "disabled" },
      { MAIL_MODE: "simulated" },
      { RESEND_API_KEY: "" },
      { RESEND_API_KEY: "not a key" },
      { MAIL_FROM: "" },
      { MAIL_FROM: "a@example.org\r\nBcc: other@example.org" },
      { INQUIRY_TO: "a@example.org,b@example.org" },
      { INQUIRY_TO: " " },
    ]) {
      const response = await handleInquiry(post(), { ...env, ...mailSettings(), ...change });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "inquiries_unavailable",
        reference: expect.any(String),
      });
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it("reverifies a manual retry after a lost response and produces only one simulated delivery", async () => {
    const { env, verify: network, log } = setup();
    const config = { ...env, ...mailSettings() };
    const submissionId = crypto.randomUUID();
    const reference = submissionId.slice(0, 8).toUpperCase();
    const providerId = crypto.randomUUID();
    const challenges = new Set<string>();
    let attempts = 0;
    let deliveries = 0;
    let firstBody: BodyInit | null | undefined;
    network.mockImplementation(async (url, init) => {
      if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
        challenges.add(JSON.parse(String(init?.body)).response);
        return Response.json(accepted);
      }
      if (url !== "https://api.resend.com/emails") throw new Error("Unexpected destination");
      attempts++;
      const key = new Headers(init?.headers).get("Idempotency-Key");
      if (key !== "inquiry/" + submissionId || challenges.size !== attempts)
        return new Response(null, { status: 409 });
      if (attempts === 1) {
        firstBody = init?.body;
        deliveries++;
        throw new Error("Lost response after acceptance");
      }
      if (firstBody !== init?.body) return new Response(null, { status: 409 });
      return Response.json({ id: providerId });
    });
    const first = await handleInquiry(post({ submissionId }), config);
    expect(first.status).toBe(503);
    expect(attempts).toBe(1);
    const retry = await handleInquiry(post({ submissionId }), config);
    expect(retry.status).toBe(202);
    expect(await retry.json()).toEqual({ reference });
    expect(challenges.size).toBe(2);
    expect(attempts).toBe(2);
    expect(deliveries).toBe(1);
    expect(log.mock.calls[1]).toEqual([{ reference, outcome: "accepted", durationMs: expect.any(Number) }]);
  });

  it.each([
    [409, "mail_conflict"],
    [422, "mail_rejected"],
    [429, "mail_quota"],
    [503, "mail_unconfirmed"],
  ] as const)("keeps provider HTTP %i details out of the public response and logs", async (status, outcome) => {
    const { env, verify: network, log } = setup();
    network
      .mockResolvedValueOnce(Response.json(accepted))
      .mockResolvedValueOnce(Response.json({ message: "Internal provider details" }, { status }));
    const response = await handleInquiry(post(), { ...env, ...mailSettings() });
    expect(network).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(503);
    expect(response.headers.has("Retry-After")).toBe(false);
    const body = await response.json<{ reference: string }>();
    expect(body).toEqual({ error: "submission_unconfirmed", reference: expect.any(String) });
    expect(log.mock.calls).toEqual([[{ reference: body.reference, outcome, durationMs: expect.any(Number) }]]);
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
    expect(verify).not.toHaveBeenCalled();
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
    expect(body).toEqual({ reference: submissionId.slice(0, 8).toUpperCase() });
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

  it("aborts a stalled send and ignores a late receipt without an automatic retry", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { env, verify: network, log } = setup();
    network.mockResolvedValueOnce(Response.json(accepted)).mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 6_000));
      return Response.json({ id: crypto.randomUUID() });
    });
    const result = handleInquiry(post(), { ...env, ...mailSettings() });
    await vi.advanceTimersByTimeAsync(5_001);
    const response = await result;
    expect(response.status).toBe(503);
    expect(network.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
    const body = await response.json<{ reference: string }>();
    expect(body).toEqual({ error: "submission_unconfirmed", reference: expect.any(String) });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(network).toHaveBeenCalledTimes(2);
    expect(log.mock.calls).toEqual([
      [{ reference: body.reference, outcome: "submission_unconfirmed", durationMs: expect.any(Number) }],
    ]);
  });
});

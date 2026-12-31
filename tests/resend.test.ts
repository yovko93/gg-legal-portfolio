import { afterEach, describe, expect, it, vi } from "vitest";
import type { Submission } from "../shared/inquiry";
import { MailDeliveryError, resendEmailService } from "../worker/email/resend";

const route = { from: "forms@notify.example.com", to: "office@example.org" };

function submission(): Submission {
  return {
    service: "contract",
    name: "Тест",
    email: crypto.randomUUID() + "@example.org",
    message: "Тест",
    submissionId: crypto.randomUUID(),
  };
}

function mockService(reply: typeof fetch, key = crypto.randomUUID()) {
  vi.stubGlobal("fetch", reply);
  return resendEmailService(key, route);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Resend REST transport", () => {
  it("submits a single plain-text notification with the request deadline and a stable key", async () => {
    const input = submission();
    const key = crypto.randomUUID();
    const id = crypto.randomUUID();
    const signal = new AbortController().signal;
    const reply = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id }));
    const mail = mockService(reply, key);
    expect(await mail.send(input, signal)).toEqual({ messageId: id });
    expect(reply).toHaveBeenCalledOnce();
    const [url, init] = reply.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBe(signal);
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization") === "Bearer " + key).toBe(true);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("User-Agent")).toBeTruthy();
    expect(headers.get("Idempotency-Key")).toBe("inquiry/" + input.submissionId);
    const data = JSON.parse(String(init?.body));
    expect(Object.keys(data).sort()).toEqual(["from", "reply_to", "subject", "text", "to"]);
    expect(data.to).toEqual([route.to]);
    expect(data.from).toContain(route.from);
    expect(data.reply_to === input.email).toBe(true);
  });

  it("survives a lost response by repeating identical bytes only on an explicit retry", async () => {
    const input = submission();
    const id = crypto.randomUUID();
    const signal = new AbortController().signal;
    const reply = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("Connection lost after acceptance"))
      .mockResolvedValueOnce(Response.json({ id }));
    const mail = mockService(reply);
    await expect(mail.send(input, signal)).rejects.toMatchObject({ kind: "unconfirmed" });
    expect(reply).toHaveBeenCalledOnce();
    expect(await mail.send({ ...input }, signal)).toEqual({ messageId: id });
    expect(reply).toHaveBeenCalledTimes(2);
    const first = reply.mock.calls[0]![1]!;
    const second = reply.mock.calls[1]![1]!;
    expect(first.body === second.body).toBe(true);
    expect(new Headers(second.headers).get("Idempotency-Key")).toBe(
      new Headers(first.headers).get("Idempotency-Key"),
    );
  });

  it("classifies failures without exposing provider diagnostics or retrying", async () => {
    const input = submission();
    const signal = new AbortController().signal;
    for (const [status, kind] of [
      [403, "rejected"],
      [409, "conflict"],
      [422, "rejected"],
      [429, "quota"],
      [408, "unconfirmed"],
      [502, "unconfirmed"],
      [307, "unconfirmed"],
      [202, "unconfirmed"],
    ] as const) {
      const reply = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ id: crypto.randomUUID(), message: input.email }, { status }));
      const error = await mockService(reply)
        .send(input, signal)
        .catch((cause: unknown) => cause);
      expect(error).toBeInstanceOf(MailDeliveryError);
      expect(error).toMatchObject({ kind, message: "Email submission failed" });
      expect(JSON.stringify(error).includes(input.email)).toBe(false);
      expect(reply).toHaveBeenCalledOnce();
    }
  });

  it("rejects malformed or contradictory HTTP 200 receipts", async () => {
    const id = crypto.randomUUID();
    for (const response of [
      Response.json({}),
      Response.json(null),
      Response.json({ id: 1 }),
      Response.json({ id: "invalid" }),
      Response.json({ id: "00000000-0000-0000-0000-000000000000" }),
      Response.json({ id, error: "rejected" }),
      new Response(JSON.stringify({ id })),
      new Response("{", { headers: { "Content-Type": "application/json" } }),
    ]) {
      const mail = mockService(async () => response);
      await expect(mail.send(submission(), new AbortController().signal)).rejects.toMatchObject({
        kind: "unconfirmed",
      });
    }
  });

  it("ignores late responses and never starts a request after cancellation", async () => {
    const controller = new AbortController();
    const reply = vi.fn<typeof fetch>(async () => {
      controller.abort();
      return Response.json({ id: crypto.randomUUID() });
    });
    const mail = mockService(reply);
    const input = submission();
    await expect(mail.send(input, controller.signal)).rejects.toMatchObject({ kind: "unconfirmed" });
    await expect(mail.send(input, controller.signal)).rejects.toMatchObject({ kind: "unconfirmed" });
    expect(reply).toHaveBeenCalledOnce();
  });
});

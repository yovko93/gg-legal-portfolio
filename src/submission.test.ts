import { afterEach, describe, expect, it, vi } from "vitest";
import type { Inquiry } from "../shared/inquiry";
import { prepareSubmission, retryExpired, sendInquiry } from "./submission";

const inquiry: Inquiry = { service: "appeal", email: "test@example.org", name: "Ива", message: "Тест" };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Inquiry submission", () => {
  it("reuses an ID only for the same normalized fields and the same pending inquiry", () => {
    const previous = prepareSubmission(inquiry);
    expect(prepareSubmission({ ...inquiry }, previous)).toEqual(previous);
    expect(prepareSubmission(inquiry).submission.submissionId).not.toBe(previous.submission.submissionId);
    for (const change of [
      { service: "contract" },
      { name: "Тест" },
      { email: "other@example.org" },
      { message: "Промяна" },
      { deadline: "2099-01-02" },
    ] satisfies Partial<Inquiry>[]) {
      const updated = prepareSubmission({ ...inquiry, ...change }, previous);
      expect(updated.submission.submissionId).not.toBe(previous.submission.submissionId);
    }
  });

  it("counts retries from the first uncertain POST and stops on clock reversal or an expired window", () => {
    const start = Date.parse("2030-01-01T10:00:00Z");
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    const first = prepareSubmission(inquiry);
    now.mockReturnValue(start + 86_400_000);
    expect(retryExpired(inquiry, first)).toBe(false);
    first.uncertainSince = start;
    now.mockReturnValue(start + 23 * 60 * 60 * 1000);
    expect(retryExpired(inquiry, first)).toBe(false);
    const retry = prepareSubmission(inquiry, first);
    expect(retry).toBe(first);
    for (const elapsed of [-1, 86_385_000, 86_400_000]) {
      now.mockReturnValue(start + elapsed);
      expect(retryExpired(inquiry, retry)).toBe(true);
      expect(retryExpired({ ...inquiry, name: "Промяна" }, retry)).toBe(false);
    }
  });

  it("respects an HTTP-date and falls back to one minute when Retry-After is missing", async () => {
    const now = Date.parse("2030-01-01T10:00:00Z");
    vi.spyOn(Date, "now").mockReturnValue(now);
    const headers = { "Retry-After": new Date(now + 12_000).toUTCString() };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 429, headers }))
        .mockResolvedValueOnce(new Response(null, { status: 429 })),
    );
    const request = prepareSubmission(inquiry).submission;
    expect(await sendInquiry(request, crypto.randomUUID())).toMatchObject({
      accepted: false,
      retryAt: now + 12_000,
    });
    expect(await sendInquiry(request, crypto.randomUUID())).toMatchObject({
      accepted: false,
      retryAt: now + 60_000,
    });
  });

  it("does not automatically repeat an uncertain request", async () => {
    const fetch = vi.fn().mockRejectedValue(new DOMException("Test timeout", "TimeoutError"));
    vi.stubGlobal("fetch", fetch);
    const result = await sendInquiry(prepareSubmission(inquiry).submission, crypto.randomUUID());
    expect(result.accepted).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/inquiries",
      expect.objectContaining({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) }),
    );
  });

  it("only accepts receipts for the current submission and its delivery mode", async () => {
    const request = prepareSubmission(inquiry).submission;
    const reference = request.submissionId.slice(0, 8).toUpperCase();
    const other = reference === "00000000" ? "FFFFFFFF" : "00000000";
    const preview = "local-preview:" + crypto.randomUUID();
    const challenge = crypto.randomUUID();
    const reply = (status: number, body: object) =>
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status })));
    reply(202, { reference: other });
    expect(await sendInquiry(request, challenge)).toMatchObject({ accepted: false, uncertain: true });
    reply(202, { reference });
    expect(await sendInquiry(request, preview)).toMatchObject({ accepted: false });
    reply(200, { simulated: true, reference });
    expect(await sendInquiry(request, challenge)).toMatchObject({ accepted: false, uncertain: true });
    reply(200, { simulated: true, reference });
    expect(await sendInquiry(request, preview)).toEqual({ accepted: false, simulated: true, reference });
    reply(202, { reference });
    expect(await sendInquiry(request, challenge)).toEqual({ accepted: true, reference });
  });

  it("never displays raw server errors or treats invalid receipts as acceptance", async () => {
    for (const response of [
      Response.json({ error: "internal" }, { status: 403 }),
      Response.json({ error: "internal" }, { status: 422 }),
      Response.json({ reference: "invalid receipt" }, { status: 202 }),
      new Response("internal", { status: 202 }),
    ]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      const result = await sendInquiry(prepareSubmission(inquiry).submission, crypto.randomUUID());
      expect(result).toMatchObject({ accepted: false, message: expect.stringMatching(/[А-Яа-я]/) });
      expect(JSON.stringify(result)).not.toContain("internal");
    }
  });
});

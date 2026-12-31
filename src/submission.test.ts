import { afterEach, describe, expect, it, vi } from "vitest";
import type { Inquiry } from "../shared/inquiry";
import { prepareSubmission, sendInquiry } from "./submission";

const inquiry: Inquiry = { service: "appeal", email: "test@example.org", name: "Ива", message: "Тест" };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Inquiry submission", () => {
  it("reuses an ID only for the same normalized fields and the same pending inquiry", () => {
    const previous = prepareSubmission(inquiry);
    expect(prepareSubmission({ ...inquiry }, previous)).toEqual(previous);
    expect(prepareSubmission(inquiry).submissionId).not.toBe(previous.submissionId);
    for (const change of [
      { service: "contract" },
      { name: "Тест" },
      { email: "other@example.org" },
      { message: "Промяна" },
      { deadline: "2099-01-02" },
    ] satisfies Partial<Inquiry>[]) {
      const updated = prepareSubmission({ ...inquiry, ...change }, previous);
      expect(updated.submissionId).not.toBe(previous.submissionId);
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
    const request = prepareSubmission(inquiry);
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
    const result = await sendInquiry(prepareSubmission(inquiry), crypto.randomUUID());
    expect(result.accepted).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/api/inquiries",
      expect.objectContaining({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) }),
    );
  });

  it("never displays raw server errors or treats invalid receipts as acceptance", async () => {
    for (const response of [
      Response.json({ error: "internal" }, { status: 403 }),
      Response.json({ error: "internal" }, { status: 422 }),
      Response.json({ reference: "invalid receipt" }, { status: 202 }),
      new Response("internal", { status: 202 }),
    ]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      const result = await sendInquiry(prepareSubmission(inquiry), crypto.randomUUID());
      expect(result).toEqual({ accepted: false, message: expect.stringMatching(/[А-Яа-я]/) });
      expect(JSON.stringify(result)).not.toContain("internal");
    }
  });
});

import { describe, expect, it } from "vitest";
import { maxBodyBytes, readInquiry } from "../worker/request";

const encode = (text: string) => new TextEncoder().encode(text);

function fields() {
  return {
    service: "appeal",
    name: " Ива ",
    email: " test@example.org ",
    message: " Тест\nПример ",
    submissionId: crypto.randomUUID(),
    turnstileToken: crypto.randomUUID(),
  };
}

function post(body: BodyInit, contentType = "application/json") {
  return new Request("https://portfolio.example/api/inquiries", {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });
}

function chunks(...parts: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
}

describe("Inquiry request boundary", () => {
  it("normalizes the inquiry and keeps verification data separate", async () => {
    const data = fields();
    const request = post(JSON.stringify(data), 'Application/JSON; charset="UTF-8"');
    const result = await readInquiry(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.token === data.turnstileToken).toBe(true);
    expect(result.inquiry).toEqual({
      service: "appeal",
      name: "Ива",
      email: "test@example.org",
      message: "Тест\nПример",
      submissionId: data.submissionId,
    });
  });

  it("rejects unsupported media types and encodings before reading", async () => {
    for (const type of ["text/plain", "application/jsonp", "application/json; charset=utf-16"]) {
      const request = post("{}", type);
      expect(await readInquiry(request)).toEqual({ ok: false, status: 415 });
      expect(request.bodyUsed).toBe(false);
    }
    const request = post("{}");
    request.headers.set("Content-Encoding", "gzip");
    expect(await readInquiry(request)).toEqual({ ok: false, status: 415 });
  });

  it("rejects an oversized declared length before reading", async () => {
    const request = post(chunks(encode("{}")));
    request.headers.set("Content-Length", String(maxBodyBytes + 1));
    expect(await readInquiry(request)).toEqual({ ok: false, status: 413 });
    expect(request.bodyUsed).toBe(false);
  });

  it("rejects malformed or inconsistent Content-Length values", async () => {
    for (const length of ["3, 5", "-1", "12"]) {
      const request = post(chunks(encode(JSON.stringify(fields()))));
      request.headers.set("Content-Length", length);
      expect(await readInquiry(request)).toEqual({ ok: false, status: 400 });
    }
  });

  it("counts streamed bytes and decodes a split UTF-8 character at the 32 KiB boundary", async () => {
    expect(maxBodyBytes).toBe(32768);
    const bytes = encode(JSON.stringify({ ...fields(), deadline: "2099-12-31" }));
    const split = bytes.findIndex((byte) => byte > 127) + 1;
    const padding = new Uint8Array(maxBodyBytes - bytes.length).fill(32);
    const request = post(chunks(bytes.slice(0, split), bytes.slice(split), padding));
    expect(request.headers.has("Content-Length")).toBe(false);
    const result = await readInquiry(request);
    expect(result.ok && result.inquiry.deadline).toBe("2099-12-31");

    for (const length of [null, "10"]) {
      const over = post(chunks(bytes.slice(), padding.slice(), encode(" ")));
      if (length !== null) over.headers.set("Content-Length", length);
      expect(await readInquiry(over)).toEqual({ ok: false, status: 413 });
    }
  });

  it("stops a stream at the first excess byte without waiting for the end", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(maxBodyBytes + 1));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(await readInquiry(post(body))).toEqual({ ok: false, status: 413 });
    expect(cancelled).toBe(true);
  });

  it("cancels a stalled stream without accepting a complete JSON prefix", async () => {
    const abort = new AbortController();
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encode(JSON.stringify(fields())));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = post(body);
    const pending = readInquiry(request, abort.signal);
    await Promise.resolve();
    abort.abort();
    expect(await pending).toEqual({ ok: false, status: 400 });
    expect(cancelled).toBe(true);
    expect(request.body?.locked).toBe(false);

    const late = post(JSON.stringify(fields()));
    expect(await readInquiry(late, abort.signal)).toEqual({ ok: false, status: 400 });
    expect(late.bodyUsed).toBe(false);
  });

  it("distinguishes malformed streams, UTF-8 and JSON from invalid fields", async () => {
    const invalid = encode(JSON.stringify(fields()));
    invalid[invalid.findIndex((byte) => byte > 127)] = 0xff;
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error());
      },
    });
    for (const body of [invalid, broken, "", "{"]) {
      expect(await readInquiry(post(body))).toEqual({ ok: false, status: 400 });
    }
    for (const body of ["null", "[]", "false", "{}"]) {
      expect(await readInquiry(post(body))).toEqual({ ok: false, status: 422 });
    }
  });

  it("rejects unknown fields, including mail routing and attachments", async () => {
    for (const key of [
      "from",
      "to",
      "cc",
      "bcc",
      "replyTo",
      "subject",
      "headers",
      "attachments",
      "__proto__",
    ]) {
      const request = post(JSON.stringify({ ...fields(), [key]: "test" }));
      expect(await readInquiry(request)).toEqual({ ok: false, status: 422 });
    }
  });

  it("revalidates types, fields, UUID version and verification input", async () => {
    for (const change of [
      { service: "unknown" },
      { name: undefined },
      { name: " " },
      { name: 1 },
      { email: "test@example.org\r\nBcc: other@example.org" },
      { message: ["test"] },
      { message: "А".repeat(2001) },
      { deadline: null },
      { deadline: "2099-02-29" },
      { deadline: "2001-01-01" },
      { submissionId: undefined },
      { submissionId: "5d3eb290-b519-11ee-9341-9fd76f1c291f" },
      { turnstileToken: undefined },
      { turnstileToken: "" },
      { turnstileToken: " " + crypto.randomUUID() },
      { turnstileToken: "a".repeat(2049) },
    ]) {
      const request = post(JSON.stringify({ ...fields(), ...change }));
      expect(await readInquiry(request)).toEqual({ ok: false, status: 422 });
    }
    const maxToken = post(JSON.stringify({ ...fields(), turnstileToken: "a".repeat(2048) }));
    expect((await readInquiry(maxToken)).ok).toBe(true);
  });
});

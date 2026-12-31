import type { Submission } from "../shared/inquiry";
import { readInquiry } from "./request";
import { verifyTurnstile } from "./turnstile";

type InquiryEnv = Pick<Env, "APP_ENV" | "INQUIRY_LIMIT"> & {
  ALLOWED_ORIGIN?: string;
  TURNSTILE_SECRET_KEY?: string;
};

// M5 supplies the adapter. Only validated fields and the stable submission ID cross this boundary.
export interface InquiryEmailService {
  send(inquiry: Submission, signal: AbortSignal): Promise<{ messageId: string }>;
}

const inputErrors = {
  400: "invalid_request",
  413: "request_too_large",
  415: "unsupported_media_type",
  422: "invalid_inquiry",
} as const;

// Bound each step independently. A late verification must never continue into a send.
async function bounded<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Deadline exceeded"));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function handleInquiry(request: Request, env: InquiryEnv, mail?: InquiryEmailService) {
  const start = Date.now();
  const reference = crypto.randomUUID();

  function respond(status: number, outcome: string, extra: Record<string, string> = {}) {
    // Never log a request, a binding key, an exception or an upstream response.
    console.info({ reference, outcome, durationMs: Date.now() - start });
    const body = status === 202 ? { reference } : { error: outcome, reference };
    return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
  }

  if (request.method !== "POST") return respond(405, "method_not_allowed", { Allow: "POST" });
  const url = new URL(request.url);
  if (url.search) return respond(400, "invalid_request");
  if (request.headers.get("Origin") !== url.origin) return respond(403, "origin_rejected");

  const local = env.APP_ENV === "local";
  if (local) {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return respond(403, "origin_rejected");
  } else {
    if (!env.ALLOWED_ORIGIN) return respond(503, "inquiries_unavailable");
    if (url.protocol !== "https:" || url.origin !== env.ALLOWED_ORIGIN) {
      return respond(403, "origin_rejected");
    }
  }

  // Cloudflare sets this at the public edge. Never fall back to a forwarded or client-provided IP.
  const source = local ? "loopback" : request.headers.get("CF-Connecting-IP");
  if (!source) return respond(503, "inquiries_unavailable");

  try {
    const limit = await bounded(1_000, () => env.INQUIRY_LIMIT.limit({ key: source }));
    if (!limit.success) return respond(429, "rate_limited", { "Retry-After": "60" });

    const input = await bounded(3_000, (signal) => readInquiry(request, signal));
    if (!input.ok) return respond(input.status, inputErrors[input.status]);

    // Local dev/CI never contacts a provider, even if a secrets file is present.
    if (local) return respond(503, "inquiries_unavailable");
    const secret = env.TURNSTILE_SECRET_KEY;
    if (!secret?.trim()) return respond(503, "inquiries_unavailable");
    const verified = await bounded(4_000, (signal) =>
      verifyTurnstile(input.token, secret, url.hostname, signal),
    );
    if (!verified) return respond(403, "verification_failed");

    if (!mail) return respond(503, "inquiries_unavailable");
    const receipt = await bounded(5_000, (signal) => mail.send(input.inquiry, signal));
    if (typeof receipt?.messageId !== "string" || !receipt.messageId.trim()) {
      return respond(503, "submission_unconfirmed");
    }
    return respond(202, "accepted");
  } catch {
    return respond(503, "submission_unconfirmed");
  }
}

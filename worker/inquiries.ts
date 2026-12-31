import { inquiryReference, isLoopback, previewPrefix, uuidV4, type Submission } from "../shared/inquiry";
import { MailDeliveryError } from "./email/resend";
import { configuredMail, simulatedMail, type MailSettings } from "./email/service";
import { readInquiry } from "./request";
import { verifyTurnstile } from "./turnstile";

type InquiryEnv = MailSettings &
  Pick<Env, "INQUIRY_LIMIT"> & {
    ALLOWED_ORIGIN?: string;
    TURNSTILE_SECRET_KEY?: string;
  };

// Check local bindings only. A healthy Worker cannot confirm external delivery.
export function inquiryMode(env: InquiryEnv, url: URL) {
  if (env.APP_ENV === "local") return env.MAIL_MODE === "simulated" ? "simulated" : undefined;
  if (env.MAIL_MODE === "disabled") return "disabled";
  if (
    url.protocol === "https:" &&
    env.ALLOWED_ORIGIN === url.origin &&
    env.TURNSTILE_SECRET_KEY?.trim() &&
    env.INQUIRY_LIMIT &&
    configuredMail(env)
  )
    return "resend";
}

// Only validated fields and the stable submission ID cross this boundary.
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
  let reference: string = crypto.randomUUID();

  function respond(status: number, outcome: string, extra: Record<string, string> = {}) {
    // Never log a request, a binding key, an exception or an upstream response.
    const event = { reference, outcome, durationMs: Date.now() - start };
    if (
      env.APP_ENV === "production" &&
      (outcome.startsWith("mail_") || outcome === "submission_unconfirmed")
    ) {
      console.warn(event);
    } else {
      console.info(event);
    }
    const body =
      status === 202
        ? { reference }
        : status === 200
          ? { reference, simulated: true }
          : { error: outcome.startsWith("mail_") ? "submission_unconfirmed" : outcome, reference };
    return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
  }

  if (request.method !== "POST") return respond(405, "method_not_allowed", { Allow: "POST" });
  const url = new URL(request.url);
  if (url.search) return respond(400, "invalid_request");
  if (request.headers.get("Origin") !== url.origin) return respond(403, "origin_rejected");

  const local = env.APP_ENV === "local";
  if (local) {
    if (!isLoopback(url.hostname)) return respond(403, "origin_rejected");
  } else {
    if (!env.ALLOWED_ORIGIN) return respond(503, "inquiries_unavailable");
    if (url.protocol !== "https:" || url.origin !== env.ALLOWED_ORIGIN) {
      return respond(403, "origin_rejected");
    }
    // A cached form can still post during an outage. Do not read its body or contact a provider.
    if (env.MAIL_MODE !== "resend") return respond(503, "inquiries_unavailable");
  }

  // Cloudflare sets this at the public edge. Never fall back to a forwarded or client-provided IP.
  const source = local ? "loopback" : request.headers.get("CF-Connecting-IP");
  if (!source) return respond(503, "inquiries_unavailable");

  try {
    const limit = await bounded(1_000, () => env.INQUIRY_LIMIT.limit({ key: source }));
    if (!limit.success) return respond(429, "rate_limited", { "Retry-After": "60" });

    const input = await bounded(3_000, (signal) => readInquiry(request, signal));
    if (!input.ok) return respond(input.status, inputErrors[input.status]);

    // Both the loopback origin and the server's environment must allow a simulation.
    // A local preview marker can never authorize a real delivery.
    const preview = input.token.startsWith(previewPrefix);
    if (local) {
      if (env.MAIL_MODE !== "simulated" || !preview) return respond(503, "inquiries_unavailable");
      if (!uuidV4.test(input.token.slice(previewPrefix.length))) return respond(403, "verification_failed");
      await bounded(5_000, (signal) => simulatedMail.send(input.inquiry, signal));
      reference = inquiryReference(input.inquiry.submissionId);
      return respond(200, "simulated");
    }

    if (preview) return respond(403, "verification_failed");
    const delivery = mail ?? configuredMail(env);
    const secret = env.TURNSTILE_SECRET_KEY;
    if (!delivery || !secret?.trim()) return respond(503, "inquiries_unavailable");
    const verified = await bounded(4_000, (signal) =>
      verifyTurnstile(input.token, secret, url.hostname, signal),
    );
    if (!verified) return respond(403, "verification_failed");

    const receipt = await bounded(5_000, (signal) => delivery.send(input.inquiry, signal));
    if (typeof receipt?.messageId !== "string" || !receipt.messageId.trim()) {
      return respond(503, "submission_unconfirmed");
    }
    reference = inquiryReference(input.inquiry.submissionId);
    return respond(202, "accepted");
  } catch (error) {
    if (error instanceof MailDeliveryError) return respond(503, "mail_" + error.kind);
    return respond(503, "submission_unconfirmed");
  }
}

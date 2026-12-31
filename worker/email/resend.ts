import type { InquiryEmailService } from "../inquiries";
import { buildNotification, type MailRoute } from "./notification";

const endpoint = "https://api.resend.com/emails";
const messageId = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export class MailDeliveryError extends Error {
  constructor(readonly kind: "quota" | "conflict" | "rejected" | "unconfirmed") {
    super("Email submission failed");
    this.name = "MailDeliveryError";
  }
}

function failure(status: number) {
  if (status === 429) return new MailDeliveryError("quota");
  if (status === 409) return new MailDeliveryError("conflict");
  if (status >= 400 && status < 500 && status !== 408) return new MailDeliveryError("rejected");
  return new MailDeliveryError("unconfirmed");
}

export function resendEmailService(apiKey: string, route: MailRoute): InquiryEmailService {
  return {
    async send(inquiry, signal) {
      // One attempt per visitor action. Do not retain provider diagnostics or transport errors.
      let response: Response;
      try {
        signal.throwIfAborted();
        response = await fetch(endpoint, {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            Authorization: "Bearer " + apiKey,
            "Content-Type": "application/json",
            "User-Agent": "gg-legal-portfolio/1.0",
            "Idempotency-Key": "inquiry/" + inquiry.submissionId,
          },
          body: JSON.stringify(buildNotification(inquiry, route)),
        });
        signal.throwIfAborted();
      } catch {
        throw new MailDeliveryError("unconfirmed");
      }

      const type = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
      if (response.status !== 200 || type !== "application/json" || response.redirected) {
        void response.body?.cancel().catch(() => undefined);
        throw failure(response.status);
      }

      // Resend's send endpoint returns a single JSON receipt. Acceptance does not imply delivery.
      const receipt = await response.json<{ id?: unknown } | null>().catch(() => null);
      if (
        signal.aborted ||
        typeof receipt?.id !== "string" ||
        !messageId.test(receipt.id) ||
        Object.keys(receipt).length !== 1
      ) {
        throw new MailDeliveryError("unconfirmed");
      }
      return { messageId: receipt.id };
    },
  };
}

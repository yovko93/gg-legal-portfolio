import { singleAddress } from "../../shared/inquiry";
import type { InquiryEmailService } from "../inquiries";
import { buildNotification } from "./notification";
import { resendEmailService } from "./resend";

export type MailSettings = {
  APP_ENV: Env["APP_ENV"];
  MAIL_MODE: string;
  MAIL_FROM?: string;
  INQUIRY_TO?: string;
  RESEND_API_KEY?: string;
};

// This adapter has no network or storage dependencies. Never retain the generated message.
export const simulatedMail: InquiryEmailService = {
  async send(inquiry, signal) {
    signal.throwIfAborted();
    buildNotification(inquiry, { from: "forms@notify.example.org", to: "office@example.org" });
    return { messageId: "simulated/" + inquiry.submissionId };
  },
};

export function configuredMail(env: MailSettings): InquiryEmailService | undefined {
  const { APP_ENV, MAIL_MODE, MAIL_FROM, INQUIRY_TO, RESEND_API_KEY } = env;
  if (APP_ENV !== "staging" && APP_ENV !== "production") return;
  if (MAIL_MODE !== "resend" || !RESEND_API_KEY || /[^!-~]/.test(RESEND_API_KEY)) return;
  if (!MAIL_FROM || !singleAddress(MAIL_FROM) || !INQUIRY_TO || !singleAddress(INQUIRY_TO)) return;
  return resendEmailService(RESEND_API_KEY, { from: MAIL_FROM, to: INQUIRY_TO });
}

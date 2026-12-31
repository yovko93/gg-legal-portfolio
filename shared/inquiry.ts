export const serviceIds = ["appeal", "contract", "authority", "bidder"] as const;
export const messageLimit = 2000;
export const inquiryAction = "inquiry";
export const previewPrefix = "local-preview:";

export const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type ServiceId = (typeof serviceIds)[number];

export function isLoopback(hostname: string) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}
export function inquiryReference(submissionId: string): string {
  if (!uuidV4.test(submissionId)) throw new Error("Invalid submission ID");
  return submissionId.slice(0, 8).toUpperCase();
}

export function isService(value: string | undefined): value is ServiceId {
  return serviceIds.some((id) => id === value);
}

export type InquiryFields = {
  service: string;
  email: string;
  name: string;
  message: string;
  deadline: string;
};

export type Inquiry = {
  service: ServiceId;
  email: string;
  name: string;
  message: string;
  deadline?: string;
};

// Only these fields survive across retries or reach the email adapter.
export type Submission = Inquiry & { submissionId: string };

export function isChallengeToken(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 2048 && !/\s/.test(value);
}

type ValidationResult =
  { ok: true; value: Inquiry } | { ok: false; field: keyof InquiryFields; error: string };

export function todayInSofia(now = new Date()): string {
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
}

function validDeadline(date: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return false;
  // ISO parsing can roll a non-existent date into the following month.
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

const lineBreak = /[\r\n\u0085\u2028\u2029]/;
const localPart = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i;
const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function singleAddress(email: string): boolean {
  if (email.length > 254 || lineBreak.test(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [local = "", domain = ""] = parts;
  return (
    local.split(".").every((part) => localPart.test(part)) &&
    domain.includes(".") &&
    domain.split(".").every((label) => domainLabel.test(label))
  );
}

export function validateInquiry(fields: InquiryFields, today = todayInSofia()): ValidationResult {
  const { service, deadline } = fields;
  const email = fields.email.trim();
  const name = fields.name.trim();
  const message = fields.message.trim();

  if (!isService(service)) return { ok: false, field: "service", error: "Изберете услуга." };
  if (!email) return { ok: false, field: "email", error: "Въведете имейл за отговор." };
  if (email.length > 254) {
    return { ok: false, field: "email", error: "Имейл адресът може да съдържа до 254 знака." };
  }
  if (lineBreak.test(fields.email) || !singleAddress(email)) {
    return { ok: false, field: "email", error: "Въведете един валиден имейл адрес." };
  }
  if (!name) return { ok: false, field: "name", error: "Въведете име." };
  if (lineBreak.test(fields.name) || name.length > 100) {
    return { ok: false, field: "name", error: "Въведете име на един ред с до 100 знака." };
  }
  if (!message) return { ok: false, field: "message", error: "Опишете накратко задачата." };
  if (message.length > messageLimit) {
    return { ok: false, field: "message", error: `Съкратете описанието до ${messageLimit} знака.` };
  }
  if (deadline && !validDeadline(deadline, today)) {
    return { ok: false, field: "deadline", error: "Изберете днешна или бъдеща дата." };
  }

  const value: Inquiry = { service, email, name, message };
  if (deadline) value.deadline = deadline;
  return { ok: true, value };
}

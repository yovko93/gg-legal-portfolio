import { inquiryReference, previewPrefix, type Inquiry, type Submission } from "../shared/inquiry";

// Keep retry timing out of the request body and reserve the request timeout before key expiry.
export type Attempt = { submission: Submission; uncertainSince?: number };
const requestTimeout = 15_000;
const retryWindow = 24 * 60 * 60 * 1000 - requestTimeout;

function unchanged(inquiry: Inquiry, previous: Submission) {
  return (
    previous.service === inquiry.service &&
    previous.name === inquiry.name &&
    previous.email === inquiry.email &&
    previous.message === inquiry.message &&
    previous.deadline === inquiry.deadline
  );
}

export function retryExpired(inquiry: Inquiry, previous?: Attempt) {
  if (previous?.uncertainSince === undefined || !unchanged(inquiry, previous.submission)) return false;
  const elapsed = Date.now() - previous.uncertainSince;
  return elapsed < 0 || elapsed >= retryWindow;
}

export function prepareSubmission(inquiry: Inquiry, previous?: Attempt): Attempt {
  if (previous && unchanged(inquiry, previous.submission)) return previous;
  return { submission: { ...inquiry, submissionId: crypto.randomUUID() } };
}

export type SubmissionResult =
  | { accepted: true; reference: string }
  | { accepted: false; simulated: true; reference: string }
  | { accepted: false; message: string; retryAt?: number; uncertain?: true };

function retryTime(header: string | null) {
  const now = Date.now();
  if (header && /^\d+$/.test(header)) {
    const time = now + Number(header) * 1000;
    return Number.isSafeInteger(time) ? time : now + 60_000;
  }
  const date = Date.parse(header ?? "");
  return Number.isFinite(date) ? Math.max(now, date) : now + 60_000;
}

export async function sendInquiry(submission: Submission, turnstileToken: string): Promise<SubmissionResult> {
  const uncertain = {
    accepted: false,
    uncertain: true,
    message: "Не успяхме да потвърдим изпращането. Опитайте отново.",
  } as const;
  try {
    const response = await fetch("/api/inquiries", {
      method: "POST",
      mode: "same-origin",
      // Firefox otherwise sends Origin: null under the site's no-referrer policy.
      // Send only the origin to our own endpoint, never the page path or query.
      referrerPolicy: "strict-origin",
      redirect: "error",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...submission, turnstileToken }),
      signal: AbortSignal.timeout(requestTimeout),
    });
    const preview = turnstileToken.startsWith(previewPrefix);
    if (preview && response.status === 200) {
      const result = await response.json();
      if (
        result?.simulated === true &&
        !result.error &&
        result.reference === inquiryReference(submission.submissionId)
      ) {
        return { accepted: false, simulated: true, reference: result.reference };
      }
    }
    if (!preview && response.status === 202) {
      const result = await response.json();
      const reference = result?.reference;
      if (!result?.error && !result?.simulated && reference === inquiryReference(submission.submissionId)) {
        return { accepted: true, reference };
      }
    }
    if (response.status === 429) {
      return {
        accepted: false,
        message: "Твърде много опити за изпращане. Моля, изчакайте.",
        retryAt: retryTime(response.headers.get("Retry-After")),
      };
    }
    if (response.status === 403) {
      return { accepted: false, message: "Проверката не беше успешна. Опитайте отново." };
    }
    if ([400, 413, 415, 422].includes(response.status)) {
      return { accepted: false, message: "Запитването не е прието. Проверете данните и опитайте отново." };
    }
    if (response.status === 503 && (await response.json())?.error === "inquiries_unavailable") {
      return { accepted: false, message: "Изпращането все още не е достъпно. Можете да копирате текста." };
    }
    return uncertain;
  } catch {
    // Includes timeouts and unreadable responses. Do not retry without a visitor action.
    return uncertain;
  }
}

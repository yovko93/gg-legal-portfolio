import type { Inquiry } from "../shared/inquiry";

export type Submission = Inquiry & { submissionId: string };

export function prepareSubmission(inquiry: Inquiry, previous?: Submission): Submission {
  if (
    previous &&
    previous.service === inquiry.service &&
    previous.name === inquiry.name &&
    previous.email === inquiry.email &&
    previous.message === inquiry.message &&
    previous.deadline === inquiry.deadline
  ) {
    return previous;
  }
  return { ...inquiry, submissionId: crypto.randomUUID() };
}

export type SubmissionResult =
  { accepted: true; reference: string } | { accepted: false; message: string; retryAt?: number };

function retryTime(header: string | null) {
  const now = Date.now();
  if (header && /^\d+$/.test(header)) {
    const time = now + Number(header) * 1000;
    return Number.isSafeInteger(time) ? time : now + 60_000;
  }
  const date = Date.parse(header ?? "");
  return Number.isFinite(date) ? Math.max(now, date) : now + 60_000;
}

export async function sendInquiry(submission: Submission): Promise<SubmissionResult> {
  const uncertain = {
    accepted: false,
    message: "Не успяхме да потвърдим изпращането. Опитайте отново.",
  } as const;
  try {
    // M4 will obtain a fresh Turnstile token here, separately from the retryable payload.
    const response = await fetch("/api/inquiries", {
      method: "POST",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 202) {
      const result = await response.json();
      const reference = result?.reference;
      if (!result?.error && typeof reference === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(reference)) {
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

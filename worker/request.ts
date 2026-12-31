import { isChallengeToken, validateInquiry, type Submission } from "../shared/inquiry";

export const maxBodyBytes = 32 * 1024;
const jsonType = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedFields = new Set([
  "service",
  "email",
  "name",
  "message",
  "deadline",
  "submissionId",
  "turnstileToken",
]);

type ReadResult =
  { ok: true; inquiry: Submission; token: string } | { ok: false; status: 400 | 413 | 415 | 422 };

function parseFields(value: unknown): ReadResult {
  const invalid = { ok: false, status: 422 } as const;
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid;
  if (Object.keys(value).some((key) => !allowedFields.has(key))) return invalid;

  const fields = value as Record<string, unknown>;
  const { service, email, name, message, deadline, submissionId, turnstileToken } = fields;
  if (
    typeof service !== "string" ||
    typeof email !== "string" ||
    typeof name !== "string" ||
    typeof message !== "string" ||
    (deadline !== undefined && (typeof deadline !== "string" || !deadline)) ||
    typeof submissionId !== "string" ||
    !uuidV4.test(submissionId) ||
    !isChallengeToken(turnstileToken)
  ) {
    return invalid;
  }

  const result = validateInquiry({ service, email, name, message, deadline: deadline ?? "" });
  if (!result.ok) return invalid;
  return {
    ok: true,
    inquiry: { ...result.value, submissionId: submissionId.toLowerCase() },
    token: turnstileToken,
  };
}

export async function readInquiry(request: Request, signal?: AbortSignal): Promise<ReadResult> {
  const encoding = request.headers.get("Content-Encoding");
  if (
    !jsonType.test(request.headers.get("Content-Type") ?? "") ||
    (encoding !== null && encoding.toLowerCase() !== "identity")
  ) {
    return { ok: false, status: 415 };
  }

  const length = request.headers.get("Content-Length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) return { ok: false, status: 400 };
    if (Number(length) > maxBodyBytes) return { ok: false, status: 413 };
  }
  if (signal?.aborted || !request.body || request.body.locked) return { ok: false, status: 400 };

  // Bound memory even for chunked requests or a misleading Content-Length.
  const reader = request.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener("abort", cancel, { once: true });
  const bytes = new Uint8Array(maxBodyBytes);
  let size = 0;
  let value: unknown;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > maxBodyBytes) {
        cancel();
        return { ok: false, status: 413 };
      }
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    // Cancelling a reader can look like EOF even when a valid JSON prefix was read.
    if (signal?.aborted || (length !== null && size !== Number(length))) return { ok: false, status: 400 };
    const decoder = new TextDecoder("utf-8", { fatal: true });
    value = JSON.parse(decoder.decode(bytes.subarray(0, size)));
  } catch {
    return { ok: false, status: 400 };
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  return parseFields(value);
}

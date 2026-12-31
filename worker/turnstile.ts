import { inquiryAction } from "../shared/inquiry";

const siteverify = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const tokenErrors = new Set(["missing-input-response", "invalid-input-response", "timeout-or-duplicate"]);

type Verification = {
  success?: unknown;
  hostname?: unknown;
  action?: unknown;
  "error-codes"?: unknown;
};

export async function verifyTurnstile(
  token: string,
  secret: string,
  hostname: string,
  signal: AbortSignal,
): Promise<boolean> {
  const unavailable = "Turnstile verification unavailable";
  if (!secret?.trim() || !hostname?.trim()) throw new Error(unavailable);
  if (!token.trim()) return false;

  let result: Verification | null;
  try {
    signal.throwIfAborted();
    const response = await fetch(siteverify, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token }),
      signal,
    });
    if (response.status !== 200) throw new Error(unavailable);
    result = await response.json<Verification | null>();
    signal.throwIfAborted();
  } catch {
    // Transport and parsing errors can contain private provider details.
    throw new Error(unavailable);
  }

  const errors = result?.["error-codes"];
  if (
    result?.success === true &&
    typeof result.hostname === "string" &&
    (result.action === undefined || typeof result.action === "string") &&
    (errors === undefined || (Array.isArray(errors) && !errors.length))
  ) {
    return result.hostname === hostname && result.action === inquiryAction;
  }
  if (
    result?.success === false &&
    Array.isArray(errors) &&
    errors.length &&
    errors.every((code) => tokenErrors.has(code))
  ) {
    return false;
  }
  // Configuration failures and unknown replies are service failures.
  throw new Error(unavailable);
}

import { inquiryAction, isChallengeToken } from "../shared/inquiry";

type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  remove(id: string): void;
};

// A cancelled attempt may still be loading the script when the visitor tries again.
let loading: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  const host = window as Window & { turnstile?: Turnstile };
  if (host.turnstile) return Promise.resolve(host.turnstile);
  if (loading) return loading;

  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(fail, 10_000);
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error("Turnstile unavailable"));
    }

    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      if (!host.turnstile) return fail();
      window.clearTimeout(timer);
      resolve(host.turnstile);
    };
    document.head.append(script);
  }).finally(() => {
    loading = undefined;
  });
  return loading;
}

// Only the script is shared. Each submission attempt owns a new widget and token.
export async function requestToken(
  container: HTMLElement,
  siteKey: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!siteKey.trim()) throw new Error("Missing Turnstile site key");
  signal?.throwIfAborted();

  let removeWidget: (() => void) | undefined;
  let cancel: (() => void) | undefined;
  let timer: number | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      function fail() {
        reject(new Error("Turnstile verification failed"));
        return true; // Signal that the app handles the error without logging provider details.
      }

      function render(api: Turnstile) {
        if (signal?.aborted) return;
        timer = window.setTimeout(fail, 90_000);
        const widget = api.render(container, {
          sitekey: siteKey,
          action: inquiryAction,
          language: "bg",
          theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
          size: container.clientWidth < 300 ? "compact" : "normal",
          retry: "never",
          "refresh-expired": "never",
          "refresh-timeout": "never",
          "response-field": false,
          "error-callback": fail,
          "expired-callback": fail,
          "timeout-callback": fail,
          "unsupported-callback": fail,
          callback(token: unknown) {
            if (!isChallengeToken(token)) return fail();
            resolve(token);
          },
        });
        if (!widget) return fail();
        removeWidget = () => api.remove(widget);
        container.scrollIntoView({ block: "nearest" });
      }

      cancel = () => reject(signal?.reason);
      signal?.addEventListener("abort", cancel);
      loadTurnstile().then(render).catch(fail);
    });
  } finally {
    if (cancel) signal?.removeEventListener("abort", cancel);
    window.clearTimeout(timer);
    try {
      removeWidget?.();
    } finally {
      container.replaceChildren();
    }
  }
}

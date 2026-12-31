import { handleInquiry } from "./inquiries";
import { notFoundPage } from "./not-found";

function json(body: Record<string, string>, status: number, headers: HeadersInit = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api/health") {
      if (request.method !== "GET") {
        return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
      }
      return json({ status: "ok", mailMode: env.MAIL_MODE }, 200);
    }

    if (pathname === "/api/inquiries") return handleInquiry(request, env);

    if (pathname.startsWith("/api/")) return json({ error: "not_found" }, 404);

    return new Response(request.method === "HEAD" ? null : notFoundPage, {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Robots-Tag": "noindex",
        "Referrer-Policy": "no-referrer",
      },
    });
  },
} satisfies ExportedHandler<Env>;

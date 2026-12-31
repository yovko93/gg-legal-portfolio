import { basePolicy, pagePolicy, securityHeaders } from "../shared/headers";
import { handleInquiry } from "./inquiries";
import { notFoundPage } from "./not-found";

function json(body: Record<string, string>, status: number, headers: HeadersInit = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

async function route(request: Request, env: Env) {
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
    },
  });
}

export default {
  async fetch(request, env) {
    const response = await route(request, env);
    for (const [name, value] of Object.entries(securityHeaders)) response.headers.set(name, value);
    const isPage = response.headers.get("Content-Type")?.startsWith("text/html");
    response.headers.set(
      "Content-Security-Policy",
      (isPage ? pagePolicy : basePolicy) + "; form-action 'none'",
    );
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  },
} satisfies ExportedHandler<Env>;

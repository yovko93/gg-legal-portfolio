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

    // M4 and M5 will validate the request and send the notification.
    // In M1, never read visitor data or report a successful submission.
    if (pathname === "/api/inquiries" && request.method === "POST") {
      return json({ error: "inquiries_unavailable" }, 503);
    }

    return pathname.startsWith("/api/")
      ? json({ error: "not_found" }, 404)
      : new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

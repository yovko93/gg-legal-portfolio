// Static asset rules do not apply to responses produced by the Worker.
export const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

export const basePolicy = "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";
export const pagePolicy = basePolicy + "; style-src 'self'; img-src 'self'; font-src 'self'";

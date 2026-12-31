import type { Settings } from "./settings.ts";

export type PagePath = "/" | "/privacy/";

// The default optimized build is still a local simulation. Only a named production
// build may publish absolute URLs. Never derive them from a visitor's Host header.
export function publicationOrigin(data: Settings, environment: string | undefined) {
  if (environment !== "production") return "";
  const sample = /(?:^|[.@/])(?:example\.(?:com|org|net)|example|localhost|test|invalid)$/i;
  const { contact, privacy, seo } = data;
  const pending = [];
  const site = seo.origin ? new URL(seo.origin) : undefined;
  if (!site || site.port || sample.test(site.hostname) || /(^|\.)workers\.dev$/i.test(site.hostname))
    pending.push("seo.origin");
  if (sample.test(contact.email)) pending.push("contact.email");
  if (contact.phone.includes("X")) pending.push("contact.phone");
  if (/примерни/i.test(contact.title)) pending.push("contact.title");
  if (privacy.draft) pending.push("privacy.draft");
  // Flipping the draft flag alone must not publish the supplied local-test instructions.
  const demo =
    /тестов режим|локал(?:ен|ния|ният) тест|как работи тестът|контактите в тази версия са примерни/i;
  if (
    demo.test(privacy.summary) ||
    privacy.sections.some((s) => demo.test(s.heading) || s.paragraphs.some((p) => demo.test(p)))
  ) {
    pending.push("privacy content");
  }
  if (pending.length)
    throw new Error("Production content pending review in appsettings.json — " + pending.join(", "));
  return seo.origin;
}

export function robots(origin: string) {
  // Permit crawlers to read noindex on preview pages. Access control is separate.
  return "User-agent: *\nDisallow: /api/\n" + (origin ? "Sitemap: " + origin + "/sitemap.xml\n" : "");
}

export function sitemap(origin: string) {
  if (!origin) return;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc></url>
  <url><loc>${origin}/privacy/</loc></url>
</urlset>
`;
}

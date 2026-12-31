import { readFileSync } from "node:fs";
import { serviceIds } from "../shared/inquiry.ts";
import { serviceIcons } from "../src/services.ts";
import { themeScript } from "./headers.ts";
import type { Settings } from "./settings.ts";
import type { PagePath } from "./search.ts";

const themeToggle = readFileSync(new URL("./theme-toggle.html", import.meta.url), "utf8");

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// The two arcs have different radii. Keep long labels between the gold markers.
function stampLine(position: "top" | "bottom", label: string) {
  const maxLength = position === "top" ? 132 : 148;
  const text = label.toLocaleUpperCase("bg");
  const fit = text.length * 9 > maxLength ? ` textLength="${maxLength}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text${fit}><textPath href="#stamp-${position}" startOffset="50%">${escapeHtml(text)}</textPath></text>`;
}

function serviceCards(services: Settings["services"]) {
  return serviceIds
    .map((id) => {
      const { name, summary } = services.items[id];
      return `<button type="button" data-service="${id}" aria-haspopup="dialog">
      <svg aria-hidden="true" class="drawing"><use href="#${serviceIcons[id]}" /></svg>
      <strong>${escapeHtml(name)}</strong>
      <span>${escapeHtml(summary)}</span>
      <span class="more">
        ${escapeHtml(services.exampleLabel)}
        <svg class="ico" aria-hidden="true"><use href="#plus" /></svg>
      </span>
    </button>`;
    })
    .join("\n");
}

function faqContent(faq: Settings["faq"]) {
  const questions = faq.enabled ? faq.items.filter((item) => item.enabled) : [];
  if (!questions.length) return { faqLink: "", faqSection: "" };

  const entries = questions.map(
    ({ question, answer }) =>
      `<details name="question"><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`,
  );
  return {
    faqLink: '<a href="#faq">Въпроси</a>',
    faqSection: `<section id="faq" class="wrap faq" aria-labelledby="questions-title">
      <h2 id="questions-title">${escapeHtml(faq.title)}</h2>
      <div class="faqs">${entries.join("\n")}</div>
    </section>`,
  };
}

function metadata(title: string, description: string, origin: string, path: PagePath) {
  const tags = [
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="bg_BG" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  if (origin) {
    const url = escapeHtml(origin + path);
    tags.push(
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${escapeHtml(origin)}/assets/documents.webp" />`,
      '<meta property="og:image:alt" content="Документи на работното бюро" />',
    );
  } else {
    tags.push('<meta name="robots" content="noindex, nofollow" />');
  }
  return tags.join("\n    ");
}

type RenderOptions = {
  path?: PagePath;
  origin?: string;
  turnstileSiteKey?: string;
  localPreview?: boolean;
  mailEnabled?: boolean;
};

export function renderPage(html: string, settings: Settings, options: RenderOptions = {}) {
  const { path = "/", origin = "", turnstileSiteKey = "", localPreview = false } = options;
  const { profile, hero, contact, services, process, faq, seo, privacy } = settings;
  const { name, profession } = profile;
  const professionLower = profession.toLocaleLowerCase("bg");
  const values = { name, profession, professionLower };
  const personalize = (text: string) =>
    text.replace(/\{(name|profession|professionLower)\}/g, (_, key: keyof typeof values) => values[key]);
  const isPrivacy = path === "/privacy/";
  const seoTitle = escapeHtml(isPrivacy ? privacy.title + " | " + name : personalize(seo.title));
  const seoDescription = escapeHtml(personalize(isPrivacy ? privacy.description : seo.description));
  const notice = localPreview
    ? "Локален тест с примерни данни. Няма да бъде изпратен имейл."
    : "Формата е в тестов режим. Използвайте само примерни данни.";

  // Keep the gold underline under the final word even when the headline changes.
  const words = hero.highlightedTitle.trim().split(/\s+/);
  const last = words.pop()!;
  const phone = contact.phone.replace(/[ ()-]/g, "");
  const publicEmail = `<a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a>`;
  const publicPhone = phone.includes("X")
    ? escapeHtml(contact.phone)
    : `<a href="tel:${escapeHtml(phone)}">${escapeHtml(contact.phone)}</a>`;
  const directOnly = Boolean(origin) && (!options.mailEnabled || !turnstileSiteKey);
  const contactNotice = (message: string) =>
    directOnly
      ? `<div class="contact-notice">${message}<div class="direct-contact">${publicEmail} ${publicPhone}</div></div>`
      : "";
  const slots = {
    themeScript,
    themeToggle,
    testNotice: origin ? "" : `<p id="test-notice" class="hint">${notice}</p>`,
    directOnly: String(directOnly),
    homeNotice: contactNotice("Изпращането през сайта е спряно. Пишете ми или се обадете."),
    draftNotice: contactNotice(
      "Тук можете само да подготвите и копирате текста. Изпратете го по имейл или се обадете.",
    ),
    localPreview: String(localPreview),
    turnstileSiteKey: escapeHtml(turnstileSiteKey),
    brandModifier: name.length > 7 || name.length + profession.length > 16 ? " extended" : "",
    name: escapeHtml(name),
    profession: escapeHtml(profession),
    professionLower: escapeHtml(professionLower),
    seoTitle,
    seoDescription,
    searchMetadata: metadata(seoTitle, seoDescription, origin, path),
    privacyTitle: escapeHtml(privacy.title),
    privacyStatus: privacy.draft ? "Чернова за преглед" : "Лични данни",
    privacySummary: escapeHtml(personalize(privacy.summary)),
    privacyLinks: privacy.sections
      .map(({ heading }, i) => `<li><a href="#section-${i + 1}">${escapeHtml(heading)}</a></li>`)
      .join("\n"),
    privacySections: privacy.sections
      .map(
        ({ heading, paragraphs }, i) =>
          `<section aria-labelledby="section-${i + 1}">
        <h2 id="section-${i + 1}" tabindex="-1">${escapeHtml(heading)}</h2>
        ${paragraphs.map((p) => `<p>${escapeHtml(personalize(p))}</p>`).join("\n")}
      </section>`,
      )
      .join("\n"),
    privacyContact: privacy.draft
      ? ""
      : `<p>За въпроси и искания пишете на <a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a>.</p>`,
    heroSubtitle: escapeHtml(hero.subtitle),
    heroTitle: escapeHtml(hero.title),
    highlightStart: escapeHtml(words.join(" ")),
    highlightEnd: escapeHtml(last),
    heroDescription: escapeHtml(personalize(hero.description)),
    inquiryLabel: escapeHtml(hero.inquiryLabel),
    servicesLabel: escapeHtml(hero.servicesLabel),
    stampTitle: stampLine("top", hero.title),
    stampProfile: stampLine("bottom", `${name} · ${profession}`),
    servicesTitle: escapeHtml(services.title),
    serviceCards: serviceCards(services),
    processTitle: escapeHtml(process.title),
    processSteps: process.steps
      .map(
        ({ title, description }) => `<li><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></li>`,
      )
      .join("\n"),
    processButton: escapeHtml(process.buttonLabel),
    ...faqContent(faq),
    contactHeading: escapeHtml(contact.heading),
    contactDescription: escapeHtml(contact.description),
    contactTitle: escapeHtml(contact.title),
    publicEmail,
    publicPhone,
  };

  // A single pass keeps any template-like text in the content literal.
  return html.replace(/\{\{(\w+)\}\}/g, (_, key: keyof typeof slots) => {
    if (!Object.hasOwn(slots, key)) throw new Error(`Unknown index.html slot: ${key}`);
    return slots[key];
  });
}

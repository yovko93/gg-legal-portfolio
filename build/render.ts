import { serviceIds } from "../shared/inquiry.ts";
import { serviceIcons } from "../src/services.ts";
import type { Settings } from "./settings.ts";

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

export function renderPage(html: string, settings: Settings, turnstileSiteKey = "", localPreview = false) {
  const { profile, hero, contact, services, process, faq, seo } = settings;
  const { name, profession } = profile;
  const professionLower = profession.toLocaleLowerCase("bg");
  const values = { name, profession, professionLower };
  const personalize = (text: string) =>
    text.replace(/\{(name|profession|professionLower)\}/g, (_, key: keyof typeof values) => values[key]);

  // Keep the gold underline under the final word even when the headline changes.
  const words = hero.highlightedTitle.trim().split(/\s+/);
  const last = words.pop()!;
  const phone = contact.phone.replace(/[ ()-]/g, "");
  const slots = {
    localPreview: String(localPreview),
    turnstileSiteKey: escapeHtml(turnstileSiteKey),
    brandModifier: name.length > 7 || name.length + profession.length > 16 ? " extended" : "",
    name: escapeHtml(name),
    profession: escapeHtml(profession),
    professionLower: escapeHtml(professionLower),
    seoTitle: escapeHtml(personalize(seo.title)),
    seoDescription: escapeHtml(personalize(seo.description)),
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
    publicEmail: `<a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a>`,
    publicPhone: phone.includes("X")
      ? escapeHtml(contact.phone)
      : `<a href="tel:${escapeHtml(phone)}">${escapeHtml(contact.phone)}</a>`,
  };

  // A single pass keeps any template-like text in the content literal.
  return html.replace(/\{\{(\w+)\}\}/g, (_, key: keyof typeof slots) => {
    if (!Object.hasOwn(slots, key)) throw new Error(`Unknown index.html slot: ${key}`);
    return slots[key];
  });
}

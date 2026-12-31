import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderPage } from "./render.ts";
import { parseSettings, readSettings } from "./settings.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

describe("Public content", () => {
  it("renders only the public widget setting as an escaped attribute and loads no script on page view", () => {
    const settings = readSettings();
    expect(renderPage(html, settings)).toContain('id="challenge" data-sitekey=""');
    const page = renderPage(html, settings, { turnstileSiteKey: 'example" data-extra="test' });
    expect(page).toContain('data-sitekey="example&quot; data-extra=&quot;test"');
    expect(page).not.toContain("challenges.cloudflare.com");
  });

  it("uses the same profile in escaped text, attributes, and metadata", () => {
    const data = readSettings();
    data.profile = { name: 'Ива & "Ко"', profession: "ЮРИСТ" };
    data.seo.title = "{name} | {profession}";
    data.seo.description = "{name}, {professionLower}";
    data.hero.description = "Аз съм {name}. <script>test()</script>";
    data.hero.highlightedTitle = "Заедно.";
    const page = renderPage(html, parseSettings(data));
    expect(page).toContain("<title>Ива &amp; &quot;Ко&quot; | ЮРИСТ</title>");
    expect(page).toContain('content="Ива &amp; &quot;Ко&quot;, юрист"');
    expect(page.match(/aria-label="Ива &amp; &quot;Ко&quot; ЮРИСТ — начало"/g)).toHaveLength(1);
    expect(page).toContain("Аз съм Ива &amp; &quot;Ко&quot;. &lt;script&gt;test()&lt;/script&gt;");
    expect(page).toMatch(/class="highlight">\s+Заедно\./);
  });

  it("keeps the four service IDs and illustrations while editing the copy and ordered steps", () => {
    const data = readSettings();
    data.services.items.authority.name = "Поръчки & процедури";
    data.services.items.authority.summary = "<Начало> {{name}}";
    data.process.steps = [
      { title: "Среща", description: "Детайли" },
      { title: "Преглед", description: "Обратна връзка" },
    ];
    const page = renderPage(html, parseSettings(data));
    expect(page.match(/data-service="/g)).toHaveLength(4);
    expect(page).toMatch(/data-service="authority"[^>]*>\s*<svg[^>]*><use href="#institute"/);
    expect(page).toContain("<strong>Поръчки &amp; процедури</strong>");
    expect(page).toContain("<span>&lt;Начало&gt; {{name}}</span>");
    expect(page).toMatch(/<h3>Среща<\/h3><p>Детайли<\/p><\/li>\s*<li><h3>Преглед<\/h3>/);
  });

  it("creates direct contact links without turning a masked number into a dial link", () => {
    const data = readSettings();
    data.contact.email = "info+web@example.org";
    data.contact.phone = "+359 88X XXX XXX";
    const page = renderPage(html, parseSettings(data));
    expect(page).toContain('href="mailto:info+web@example.org"');
    expect(page).not.toContain('href="tel:');
    data.contact.phone = "+1 (202) 555-0140";
    expect(renderPage(html, data)).toContain('href="tel:+12025550140">+1 (202) 555-0140</a>');
  });

  it("renders enabled FAQs in editor order and hides the header link with the section", () => {
    const data = readSettings();
    const first = { question: "Първи?", answer: "Да & не.", enabled: true };
    const second = { question: "Втори?", answer: "Още.", enabled: true };
    const hidden = { question: "Скрит?", answer: "Скрит отговор", enabled: false };
    data.faq.enabled = true;
    data.faq.items = [second, hidden, first];
    const page = renderPage(html, parseSettings(data));
    expect(page.match(/href="#faq"/g)).toHaveLength(1);
    expect(page.match(/<summary>.*?<\/summary>/g)).toEqual([
      "<summary>Втори?</summary>",
      "<summary>Първи?</summary>",
    ]);
    expect(page).toContain("<p>Да &amp; не.</p>");
    expect(page).not.toContain("Скрит");

    data.faq.items = [first];
    expect(renderPage(html, data).match(/<summary>/g)).toHaveLength(1);
    data.faq.enabled = false;
    expect(renderPage(html, data)).not.toMatch(/id="faq"|href="#faq"|Първи\?/);
    data.faq.enabled = true;
    data.faq.items = [hidden];
    expect(renderPage(html, data)).not.toMatch(/id="faq"|href="#faq"/);
    data.faq.items = [];
    expect(renderPage(html, data)).not.toMatch(/id="faq"|href="#faq"/);
  });

  it("reports invalid fields and rejects missing or unexpected service IDs", () => {
    const data = readSettings();
    const { appeal, ...other } = data.services.items;
    expect(() => parseSettings({ ...data, services: { ...data.services, items: other } })).toThrow(
      "services.items.appeal",
    );
    expect(() =>
      parseSettings({ ...data, services: { ...data.services, items: { ...other, appeal, extra: appeal } } }),
    ).toThrow("services.items");
    expect(() => parseSettings({ ...data, secret: "not-public" })).toThrow("secret");
    data.contact.email = "invalid";
    data.contact.phone = "not a phone";
    data.hero.description = "Аз съм {typo}";
    data.process.steps = [];
    data.faq.items = [{ question: " ", answer: "Да", enabled: true }];
    for (const field of [
      "contact.email",
      "contact.phone",
      "hero.description",
      "process.steps",
      "faq.items[0].question",
    ]) {
      expect(() => parseSettings(data)).toThrow(field);
    }
  });
});

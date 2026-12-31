import { parseSettings, readSettings } from "./settings.ts";

export const fixtureRevision = "a".repeat(40);

// Synthetic values for HTML assertions only. No requests to the configured addresses.
export function releaseFixture() {
  const data = readSettings();
  data.seo.origin = "https://portfolio.fixture.bg";
  data.contact.title = "Контакти";
  data.contact.phone = "+1 (202) 555-0140";
  data.contact.email = "contact+web@portfolio.fixture.bg";
  data.privacy = {
    title: "Поверителност",
    draft: false,
    description: "Лични данни | {name}",
    summary: "Как разглеждаме запитванията.",
    sections: [{ heading: "Лични данни", paragraphs: ["Разглежда ги {name}."] }],
  };
  return parseSettings(data);
}

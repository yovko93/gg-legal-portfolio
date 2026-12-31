import { readFileSync } from "node:fs";
import { z } from "zod";
import { serviceIds } from "../shared/inquiry.ts";

const text = z.string().regex(/\S/, "Expected non-blank text");
const template = text.refine(
  (value) => !/[{}]/.test(value.replace(/\{(name|profession|professionLower)\}/g, "")),
  "Use {name}, {profession} or {professionLower} as placeholders",
);
const service = z.strictObject({
  name: text,
  summary: text,
  description: text,
  question: text,
  result: text,
  materials: text,
  tip: text,
});

const settings = z.strictObject({
  profile: z.strictObject({ name: text, profession: text }),
  hero: z.strictObject({
    subtitle: text,
    title: text,
    highlightedTitle: text,
    description: template,
    inquiryLabel: text,
    servicesLabel: text,
  }),
  services: z.strictObject({
    title: text,
    exampleLabel: text,
    items: z.record(z.enum(serviceIds), service),
  }),
  process: z.strictObject({
    title: text,
    steps: z.array(z.strictObject({ title: text, description: text })).min(1),
    buttonLabel: text,
  }),
  faq: z.strictObject({
    enabled: z.boolean(),
    title: text,
    items: z.array(z.strictObject({ question: text, answer: text, enabled: z.boolean() })),
  }),
  contact: z.strictObject({
    heading: text,
    description: text,
    title: text,
    email: z.email(),
    phone: z.union([
      z.literal("+359 88X XXX XXX"),
      z
        .string()
        .regex(/^\+?[0-9 ()-]+$/)
        .refine(
          (value) => /^\d{6,15}$/.test(value.replace(/\D/g, "")),
          "Use 6 to 15 digits for the public telephone number",
        ),
    ]),
  }),
  privacy: z.strictObject({
    draft: z.boolean(),
    title: text,
    description: template,
    summary: template,
    sections: z.array(z.strictObject({ heading: text, paragraphs: z.array(template).min(1) })).min(1),
  }),
  seo: z.strictObject({
    origin: z.union([
      z.literal(""),
      z
        .url({ protocol: /^https$/, hostname: z.regexes.domain })
        .refine(
          (value) => URL.canParse(value) && value === new URL(value).origin,
          "Use only an HTTPS origin without a trailing slash",
        ),
    ]),
    title: template,
    description: template,
  }),
});

export type Settings = z.infer<typeof settings>;

export function parseSettings(input: unknown): Settings {
  const result = settings.safeParse(input);
  if (!result.success) {
    throw new Error("Invalid appsettings.json\n" + z.prettifyError(result.error));
  }
  return result.data;
}

export function readSettings(): Settings {
  const source = readFileSync(new URL("../appsettings.json", import.meta.url), "utf8");
  try {
    return parseSettings(JSON.parse(source));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("Invalid appsettings.json — " + error.message);
    throw error;
  }
}

if (import.meta.main) {
  try {
    readSettings();
    console.log("appsettings.json is valid.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

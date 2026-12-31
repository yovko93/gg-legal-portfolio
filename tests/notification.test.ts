import { describe, expect, it } from "vitest";
import { inquiryReference, type Submission } from "../shared/inquiry";
import { buildNotification } from "../worker/email/notification";

const route = { from: "forms@notify.example.com", to: "office@example.com" };
const inquiry: Submission = {
  submissionId: "73a1f209-243d-4c72-8190-fcece83bd8b8",
  service: "contract",
  email: "test+bg@example.org",
  name: "Ива",
  message: "Тест\n\nВтори ред.",
};

describe("Inquiry notification", () => {
  it.each([
    ["appeal", "Жалби", "Жалба до административен орган"],
    ["contract", "Договори", "Изготвяне на договор"],
    ["authority", "За възложители", "Документация за възложител"],
    ["bidder", "За участници", "Оферта за обществена поръчка"],
  ] as const)("uses the approved subject and body for %s", (service, label, description) => {
    const mail = buildNotification({ ...inquiry, service, deadline: "2099-02-05" }, route);
    expect(mail).toEqual({
      from: "Георги | Уебсайт <forms@notify.example.com>",
      to: [route.to],
      reply_to: inquiry.email,
      subject: `Ново запитване — ${label} · 73A1F209`,
      text: `Име: Ива\nИмейл: test+bg@example.org\nУслуга: ${description}\nЖелан срок: 05.02.2099 г.\n\n${inquiry.message}`,
    });
  });

  it("omits a missing deadline and keeps an unchanged retry byte-identical across challenges", () => {
    const attempt = () => {
      const input = { ...inquiry, turnstileToken: crypto.randomUUID() };
      return buildNotification(input, route);
    };
    const first = attempt();
    expect(first.text).toBe(
      "Име: Ива\nИмейл: test+bg@example.org\nУслуга: Изготвяне на договор\n\n" + inquiry.message,
    );
    expect(JSON.stringify(first) === JSON.stringify(attempt())).toBe(true);
    expect(inquiryReference(inquiry.submissionId.toUpperCase())).toBe("73A1F209");
  });

  it("allows only server routing and plain text even with extra untrusted properties", () => {
    const input = {
      ...inquiry,
      message: "Subject: Тест\n<b>Пример</b>",
      from: "other@example.org",
      to: ["other@example.org"],
      reply_to: "other@example.org",
      subject: "Промяна",
      headers: { Bcc: "other@example.org" },
      html: "<b>Пример</b>",
      attachments: ["test"],
    };
    const mail = buildNotification(input, route);
    const original = buildNotification(inquiry, route);
    expect(mail).toEqual({ ...original, text: original.text.replace(inquiry.message, input.message) });
  });

  it("rejects unknown services, invalid reply headers and malformed references", () => {
    for (const service of ["constructor", "other", "appeal\r\nBcc: other@example.org"]) {
      expect(() => buildNotification({ ...inquiry, service } as Submission, route)).toThrow();
    }
    for (const email of ["a@example.org,b@example.org", "a@example.org\r\nBcc: b@example.org"]) {
      expect(() => buildNotification({ ...inquiry, email }, route)).toThrow();
    }
    for (const id of ["73a1f209", "73a1f209\r\n", inquiry.submissionId + "x"]) {
      expect(() => inquiryReference(id)).toThrow();
    }
  });
});

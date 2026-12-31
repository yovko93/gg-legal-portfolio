import { describe, expect, it } from "vitest";
import { isService, todayInSofia, validateInquiry, type InquiryFields } from "./inquiry";

function check(overrides: Partial<InquiryFields>) {
  return validateInquiry(
    { service: "appeal", email: "test@example.org", name: "Ива", message: "Тест", deadline: "", ...overrides },
    "2028-02-28",
  );
}

describe("Visitor inquiry validation", () => {
  it("only accepts the four service IDs and omits an empty deadline", () => {
    for (const service of ["appeal", "contract", "authority", "bidder"]) {
      expect(check({ service })).toEqual({
        ok: true,
        value: { service, email: "test@example.org", name: "Ива", message: "Тест" },
      });
    }
    expect(isService(undefined)).toBe(false);
    for (const service of ["", "other", "constructor"]) {
      expect(check({ service })).toMatchObject({ ok: false, field: "service", error: "Изберете услуга." });
    }
  });

  it("requires a name after trimming whitespace", () => {
    for (const name of ["", "   ", "\t\u00a0"]) {
      expect(check({ name })).toEqual({ ok: false, field: "name", error: "Въведете име." });
    }
  });

  it("trims outer whitespace, preserving Bulgarian text, internal lines and today's deadline", () => {
    const result = check({
      email: "  demo.test+bg@example.org ",
      name: "  Мария Петрова  ",
      message: " Първи ред.\n\nВтори ред. ",
      deadline: "2028-02-28",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        service: "appeal",
        email: "demo.test+bg@example.org",
        name: "Мария Петрова",
        message: "Първи ред.\n\nВтори ред.",
        deadline: "2028-02-28",
      },
    });
  });

  it("rejects malformed or multiple addresses and line breaks before trimming", () => {
    for (const email of [
      " ",
      "test",
      "a..b@example.org",
      "test@-example.org",
      "a@example.org,b@example.org",
      "a@example.org;b@example.org",
      "a@example.org\r\nBcc: b@example.org",
      "a@example.org\n",
    ]) {
      expect(check({ email })).toMatchObject({ ok: false, field: "email" });
    }
    expect(check({ name: "Тест\nИме" })).toMatchObject({ ok: false, field: "name" });
  });

  it("checks trimmed limits and requires a non-blank message", () => {
    const email = "a".repeat(64) + "@" + ("b".repeat(61) + ".").repeat(3) + "org";
    const name = "А".repeat(100);
    const message = "Я".repeat(2000);
    expect(email).toHaveLength(254);
    expect(check({ email: " " + email, name: name + " ", message: " " + message }).ok).toBe(true);
    expect(check({ email: email + "a" })).toMatchObject({ ok: false, field: "email" });
    expect(check({ name: name + "а" })).toMatchObject({ ok: false, field: "name" });
    expect(check({ message: message + "а" })).toMatchObject({ ok: false, field: "message" });
    expect(check({ message: " \n " })).toMatchObject({
      ok: false,
      field: "message",
      error: "Опишете накратко задачата.",
    });
  });

  it("accepts a leap day and rejects past, malformed and impossible dates", () => {
    expect(check({ deadline: "2028-02-29" }).ok).toBe(true);
    for (const deadline of ["2028-02-27", "2028-2-29", "2029-02-29", "2028-04-31", "2028-13-01"]) {
      expect(check({ deadline })).toMatchObject({ ok: false, field: "deadline" });
    }
  });

  it("changes the date at Sofia midnight in winter and summer", () => {
    expect(todayInSofia(new Date("2027-12-31T21:59:59Z"))).toBe("2027-12-31");
    expect(todayInSofia(new Date("2027-12-31T22:00:00Z"))).toBe("2028-01-01");
    expect(todayInSofia(new Date("2028-06-30T20:59:59Z"))).toBe("2028-06-30");
    expect(todayInSofia(new Date("2028-06-30T21:00:00Z"))).toBe("2028-07-01");
  });
});

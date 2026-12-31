import { describe, expect, it } from "vitest";
import { releaseFixture } from "./fixture.ts";
import { expectedMode, productionSiteKey, productionWorker } from "./production.ts";

describe("Production launch settings", () => {
  it("uses only the canonical domain and keeps contact-only mode independent of credentials", () => {
    const site = releaseFixture();
    const config = productionWorker(site);
    expect(config.routes).toEqual([{ pattern: new URL(site.seo.origin).hostname, custom_domain: true }]);
    expect(config.vars).toEqual({
      APP_ENV: "production",
      ALLOWED_ORIGIN: site.seo.origin,
      MAIL_MODE: "disabled",
      RELEASE_SHA: "",
    });
    expect(config.secrets).toBeUndefined();
    expect(productionSiteKey(false, "unused")).toBe("");
  });

  it("only accepts a full commit ID as the public revision", () => {
    const site = releaseFixture();
    const sha = "a".repeat(40);
    expect(productionWorker(site, "disabled", sha).vars.RELEASE_SHA).toBe(sha);
    expect(() => productionWorker(site, "disabled", sha + "\nextra")).toThrow("release commit");
  });

  it("rejects alternate ports, preview hosts and draft content even during an outage", () => {
    const site = releaseFixture();
    for (const value of ["https://preview.team.workers.dev", "https://portfolio.fixture.bg:8443"]) {
      expect(() => productionWorker({ ...site, seo: { ...site.seo, origin: value } })).toThrow("seo.origin");
    }
    site.privacy.draft = true;
    expect(() => productionWorker(site, "disabled")).toThrow("privacy.draft");
  });

  it("requires an explicit, unambiguous release mode", () => {
    for (const args of [[], ["--mode=simulated"], ["--mode=disabled", "--mode=resend"]]) {
      expect(() => expectedMode(args)).toThrow("expected mode");
    }
    expect(() => productionWorker(releaseFixture(), "simulated")).toThrow("production mail mode");
  });

  it("requires server secret names and a non-test public site key for delivery", () => {
    const config = productionWorker(releaseFixture(), expectedMode(["--mode=resend"]));
    expect(config.vars.MAIL_MODE).toBe("resend");
    expect(config.secrets?.required).toEqual([
      "TURNSTILE_SECRET_KEY",
      "RESEND_API_KEY",
      "MAIL_FROM",
      "INQUIRY_TO",
    ]);
    for (const key of ["", "synthetic-widget", "1x00000000000000000000AA"]) {
      expect(() => productionSiteKey(true, key)).toThrow("Turnstile site key");
    }
    expect(productionSiteKey(true, "public-key")).toBe("public-key");
  });
});

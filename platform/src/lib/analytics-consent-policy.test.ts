import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { POLICY_VERSION } from "./consent";
import { isAnalyticsProcessingAllowed } from "./analytics-consent-policy";

function consentCookie(analytics: boolean): string {
  return encodeURIComponent(JSON.stringify({
    v: POLICY_VERSION,
    t: Date.now(),
    preferences: false,
    analytics,
  }));
}

describe("analytics consent policy", () => {
  it("allows analytics only with current affirmative analytics consent", () => {
    assert.equal(isAnalyticsProcessingAllowed({ consentCookie: consentCookie(true) }), true);
    assert.equal(isAnalyticsProcessingAllowed({ consentCookie: consentCookie(false) }), false);
  });

  it("fails closed for missing, malformed and stale consent", () => {
    assert.equal(isAnalyticsProcessingAllowed({}), false);
    assert.equal(isAnalyticsProcessingAllowed({ consentCookie: "not-json" }), false);
    const staleCookie = encodeURIComponent(JSON.stringify({
      v: POLICY_VERSION - 1,
      t: Date.now(),
      preferences: false,
      analytics: true,
    }));
    assert.equal(isAnalyticsProcessingAllowed({ consentCookie: staleCookie }), false);
  });

  it("honours DNT even when analytics consent is otherwise granted", () => {
    assert.equal(isAnalyticsProcessingAllowed({
      consentCookie: consentCookie(true),
      doNotTrack: "1",
    }), false);
  });

  it("honours Global Privacy Control even when analytics consent is otherwise granted", () => {
    assert.equal(isAnalyticsProcessingAllowed({
      consentCookie: consentCookie(true),
      globalPrivacyControl: "1",
    }), false);
  });

  it("does not treat an unset or false privacy signal as an opt-out", () => {
    assert.equal(isAnalyticsProcessingAllowed({
      consentCookie: consentCookie(true),
      doNotTrack: "0",
      globalPrivacyControl: "0",
    }), true);
  });
});

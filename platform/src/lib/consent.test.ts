import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseConsentCookie,
  serializeConsentCookie,
  saveConsent,
  withdrawConsent,
  hasConsentCategory,
  purgeOptionalStorage,
  CONSENT_COOKIE_NAME,
  POLICY_VERSION,
  CONSENT_MAX_AGE_SECONDS,
  PREFERENCE_STORAGE_KEYS,
  ConsentRecord,
} from "./consent";

describe("Consent Library Unit Tests", () => {
  it("parses valid consent cookie correctly", () => {
    const record: ConsentRecord = {
      v: POLICY_VERSION,
      t: 1731234567890,
      preferences: true,
      analytics: false,
    };
    const serialized = encodeURIComponent(JSON.stringify(record));
    const parsed = parseConsentCookie(serialized);
    assert.deepEqual(parsed, record);
  });

  it("rejects cookies with outdated or mismatched policy versions", () => {
    const outdated = encodeURIComponent(
      JSON.stringify({ v: POLICY_VERSION - 1, t: 1731234567890, preferences: true, analytics: true })
    );
    assert.equal(parseConsentCookie(outdated), null);

    const future = encodeURIComponent(
      JSON.stringify({ v: POLICY_VERSION + 1, t: 1731234567890, preferences: true, analytics: true })
    );
    assert.equal(parseConsentCookie(future), null);
  });

  it("handles malformed JSON or corrupted strings gracefully", () => {
    assert.equal(parseConsentCookie(null), null);
    assert.equal(parseConsentCookie(undefined), null);
    assert.equal(parseConsentCookie(""), null);
    assert.equal(parseConsentCookie("invalid-not-json"), null);
    assert.equal(parseConsentCookie("%7Bmalformed"), null);
    assert.equal(parseConsentCookie(encodeURIComponent(JSON.stringify({ missingFields: true }))), null);
  });

  it("serializes consent cookie with expected attributes and security flags", () => {
    const record: ConsentRecord = {
      v: POLICY_VERSION,
      t: 1731234567890,
      preferences: true,
      analytics: true,
    };

    const insecureSerialized = serializeConsentCookie(record, false);
    assert.ok(insecureSerialized.startsWith(`${CONSENT_COOKIE_NAME}=`));
    assert.ok(insecureSerialized.includes(`Max-Age=${CONSENT_MAX_AGE_SECONDS}`));
    assert.ok(insecureSerialized.includes("SameSite=Lax"));
    assert.ok(insecureSerialized.includes("Path=/"));
    assert.ok(!insecureSerialized.includes("Secure"));

    const secureSerialized = serializeConsentCookie(record, true);
    assert.ok(secureSerialized.includes("; Secure"));
  });

  it("in simulated browser environment: saveConsent sets cookie and notifies listeners", () => {
    let dispatchedEvent: CustomEvent | null = null;
    const cookieMap = new Map<string, string>();
    const storage: Record<string, string> = {
      "skillos-theme": "dark",
      "skillos_cookie_consent_v1": "legacy",
    };

    (global as any).window = {
      location: { protocol: "https:" },
      dispatchEvent: (evt: CustomEvent) => {
        dispatchedEvent = evt;
        return true;
      },
    };
    (global as any).document = {
      get cookie() {
        return Array.from(cookieMap.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join("; ");
      },
      set cookie(val: string) {
        const [cookiePart] = val.split(";");
        const idx = cookiePart.indexOf("=");
        if (idx !== -1) {
          const k = cookiePart.slice(0, idx).trim();
          const v = cookiePart.slice(idx + 1).trim();
          cookieMap.set(k, v);
        }
      },
    };
    (global as any).localStorage = {
      getItem: (k: string) => storage[k] || null,
      setItem: (k: string, v: string) => {
        storage[k] = v;
      },
      removeItem: (k: string) => {
        delete storage[k];
      },
    };

    try {
      const saved = saveConsent(true, false);
      assert.equal(saved.v, POLICY_VERSION);
      assert.equal(saved.preferences, true);
      assert.equal(saved.analytics, false);

      assert.ok(dispatchedEvent !== null);
      assert.equal((dispatchedEvent as any).type, "skillos-consent-change");
      assert.equal(hasConsentCategory("preferences"), true);
      assert.equal(hasConsentCategory("analytics"), false);

      // Verify legacy key was cleaned up
      assert.equal(storage["skillos_cookie_consent_v1"], undefined);

      // Now withdraw consent
      const withdrawn = withdrawConsent();
      assert.equal(withdrawn.preferences, false);
      assert.equal(withdrawn.analytics, false);
      assert.equal(hasConsentCategory("preferences"), false);
      assert.equal(hasConsentCategory("analytics"), false);

      // Verify preference keys were purged on withdrawal
      assert.equal(storage["skillos-theme"], undefined);
    } finally {
      delete (global as any).window;
      delete (global as any).document;
      delete (global as any).localStorage;
    }
  });
});

# SkillOS Tests — Active Testing Log

## Session: 2026-09-09

### BUG-01: Skill Activation Null/Empty Content Runtime Verification
- **Target:** `platform/src/lib/sdk.ts` → `SkillOSClient.activateSkill()`
- **Test Harness:** `platform/scripts/test-bug-01-runtime.ts`
- **Database Schema Finding:** Column `content` in `Skill` table enforces PostgreSQL `NOT NULL` constraint (SQL error `23502` thrown when attempting raw SQL null insert).
- **Runtime Execution:** Inserted test row with falsy content (`content = ""`), invoked `activateSkill({ skillName: '__test_null_content_skill__' })`.
- **Expected Error:**
  `SkillOS Registry Error: Skill '__test_null_content_skill__' exists in the registry but has no content. Sync the registry to populate the content field.`
- **Actual Error Observed:**
  `SkillOS Registry Error: Skill '__test_null_content_skill__' exists in the registry but has no content. Sync the registry to populate the content field.`
- **Teardown:** Cleaned up test skill and activation records.
- **Result:** ✅ **PASS** — Verified in live runtime against PostgreSQL database.

---

### BQ-02 / RQ-01: Live Database Connectivity Probe Runtime Verification
- **Target:** `platform/src/app/api/connectors/[slug]/test/route.ts` & `platform/src/lib/db-probe.ts`
- **Test Harness:** `platform/scripts/test-bq-02-live-probe.ts`
- **Scope:** Real TCP network handshake + TLS negotiation + `SELECT 1` execution + timeout enforcement across database connectors (`postgresql`, `supabase`, `neon`, `planetscale`).
- **Live Valid Probe (Neon PostgreSQL):**
  - Host: `ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech`
  - Result: `ok: true`, latency: 3255ms, detail: `Connected successfully to neon (3255ms, verified SELECT 1)`.
- **Authentication Failure Handling:**
  - Injected invalid password into connection string.
  - Result: `ok: false`, caught SQLSTATE `28P01`, returned actionable error `Authentication failed: invalid username or password. Please verify your database credentials.` Zero credentials or passwords leaked.
- **Hard Timeout Boundary Test:**
  - Probed non-routable IP `10.255.255.1:5432` with `timeoutMs = 1500`.
  - Result: `ok: false`, cleanly aborted in 1517ms with error `Connection timed out after 1500ms: database host is unreachable, cold-starting, or blocked by a firewall/security group.`
- **Scheme Validation:**
  - Probed invalid protocol `http://example.com/db`.
  - Result: Rejected immediately with `Invalid connection string scheme.`
- **Result:** ✅ **PASS** — Verified against live cloud database and simulated network boundaries.

---

### BQ-03: Decision Accountability Audit Stream Export Verification
- **Target:** `platform/src/app/api/decisions/route.ts` & `platform/src/lib/decision-audit-stream.ts`
- **Test Harness:** `platform/src/lib/decision-audit-stream.test.ts` (`npm run test:decision-audit-stream`)
- **Scope:** Automated export of immutable decision records and alignment scores to external compliance archives via signed webhooks.
- **Envelope Compliance:**
  - Standardized RFC format: `specVersion: "1.0"`, `eventType: "decision.created"`, unique `eventId`, and ISO timestamp.
  - Result: Verified envelope creation and payload structure.
- **Cryptographic Signing & Verification:**
  - Signed via HMAC-SHA256 with `sha256=` prefix.
  - Verified with `timingSafeEqual`: legitimate signatures verify as `true`; tampered payloads, tampered secrets, or malformed headers strictly evaluate to `false`.
- **Live HTTP Webhook Delivery:**
  - Dispatched signed payload to local HTTP receiver endpoint.
  - Verified received headers: `X-SkillOS-Event`, `X-SkillOS-Delivery`, `X-SkillOS-Timestamp`, `X-SkillOS-Signature`.
  - Verified cryptographic authenticity on receiver side.
- **Failure Resilience:**
  - When destination returns HTTP 500 or network error, fails gracefully without throwing or blocking primary decision persistence.
  - Graceful no-op when `DECISION_AUDIT_WEBHOOK_URL` is unconfigured.
- **Result:** ✅ **PASS** — 5/5 tests passing with zero failures.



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

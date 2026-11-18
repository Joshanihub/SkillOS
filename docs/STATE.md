# SkillOS System State (Measured 2026-11-18T07:05:00Z)

## 1. Git & Deployed Version
- Current branch: `main` | HEAD: `eed4c5b` | `origin/main`: `eed4c5b` (synced: true)
- Deployed Vercel version: `eed4c5b` (healthy at https://founderskillos.xyz/api/health)
- Unmerged branches with commits not in main: none (all merged)

## 2. Skill Counts
- `registry/tier-*/*.md`: 54 active skills (`git ls-files "registry/tier-*/*.md"`)
- `registry/archive/**/*.md`: 1 skill (`software-architect-v1.0.3.md`) (total files: 55)
- Integrity manifest (`registry/skill-integrity-manifest.json`): 55 files (54 active + 1 archive)
- Production `Skill` table: 53 total (`featureFlag=true`: 52, `featureFlag=false`: 1)
- Live `/skills` page: 54 cards rendered; "Total Skills" stat displays 54
- Live homepage: displays "54 skills, each with a published specification"
- *Discrepancy explanation*: 54 active skills exist in git; 1 legacy row in prod DB is unflagged (53 total in DB); registry bundles serve all 54 active skills in <1ms without DB query.

## 3. Environments & Database Hosts
- Local `.env`: `ep-square-poetry-azvjppw3` (temporary database, 36 migrations, up to date)
- Vercel Production: `ep-silent-morning-azxq8bzr` (production database, 36 migrations, up to date)
- Confirmed: Changelog reconcile and updates migration ran on PRODUCTION (`ep-silent-morning-azxq8bzr`).

## 4. Changelog on Production
- Counts: 44 total (1 DRAFT/INTERNAL, 40 INTERNAL/INTERNAL, 3 PUBLISHED/PUBLIC)
- Public entries (3): `c2de7f27...` (DCS v1.0), `cmuvkj70...` (Security hardening), `cmuvkj86...` (Vertical skills)
- Draft entry: `cmu_catchup_mwky0bsj` (status=DRAFT, visibility=INTERNAL, firstPublishedAt=null)
- Live `/changelog` shows the 3 public entries; signed-in banner shows v7.0 DCS Policy Validator
- Publishing path: Admin UI (`/admin/changelog`) has visibility toggle only, NO publish action; requires CLI script.

## 5. Production Environment Variables (Names Only)
- Active in Vercel: `DATABASE_URL`, `DIRECT_URL`, `FEATURE_UPDATES_V2`, `AUTH_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_URL`, `NODE_ENV`. (`NEXT_PUBLIC_POSTHOG_KEY` not yet set).

## 6. Briefs Status Matrix
- Brief 6 (Operator UI Exposure): DONE | Commit `08ba8b4` / `5ebf8f4` | `evidence/raw/v-tsc.txt`
- Brief 7 (Consent Manager): DONE | Commit `151c761` / `6eea5ff` | `evidence/raw/prod-consent-e2e.txt`
- Brief 8 (Updates V2 & Changelog): DONE | Commit `6eea5ff`, `cc77ea3` | `evidence/raw/prod-changelog-reconcile.txt`
- Brief 9 (Provenance Diagrams & Redesign): NOT STARTED | - | Pending Part A & B1
- Brief 10 (Analytics): PHASES 0-1 DONE | Commit `eed4c5b` | `evidence/raw/analytics-vendors.txt`

## 7. Verified Analytics Facts
- PostHog Free Tier: 1,000,000 events/mo (https://posthog.com/pricing, fetched 2026-11-18)
- PostHog EU Cloud: AWS Frankfurt eu-central-1 (https://posthog.com/docs/data/eu-cloud, fetched 2026-11-18)
- Vercel Web Analytics Hobby allowance: 2,500 events/mo (https://vercel.com/docs/analytics/limits, fetched 2026-11-18)
- Vercel UTM support: Requires Plus $10/mo or Enterprise (https://vercel.com/docs/analytics/package, fetched 2026-11-18)

## 8. Known Open Issues
- Homepage blueprint stat bar still displays "Skills Certified" for all 54 skills though validation is self-reported.
- Admin UI lacks draft-to-published transition action for changelog entries.
- Vercel Hobby plan carries non-commercial license restriction under official terms.
- Local `.env` points to temporary Neon database (`ep-square-poetry`) while production uses `ep-silent-morning`.

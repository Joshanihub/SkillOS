# Brief 8 — Updates System V2: Review Summary

## What Changed
- `platform/src/lib/new-badge-pure.ts`: V2 badge logic with `getCatalogEffectiveFloor`, age gate, and `baselineAt`.
- `platform/src/app/api/user/new-content/route.ts`: V2 counting path using `effectiveFloor` (badge/nav parity).
- `platform/src/app/skills/page.tsx`: Queries `firstPublishedAt`/`createdAt` from DB and passes to cards.
- `platform/src/lib/section-updates.ts`: `countPublicMarketplaceSkillUpdates` includes e2e-test skills.
- `platform/prisma/schema.prisma`: Added `User.baselineAt`, `Skill.firstPublishedAt`, ChangelogEntry V2 fields.
- `scripts/migrate-updates-v2.sql`: Per-skill git dates, DRAFT/PUBLISHED lifecycle, cursor backfill.
- `docs/changelog-editorial-proposal.md`: 41-row audit table (8 PUBLIC / 33 INTERNAL), arithmetic reconciled.

## Evidence Labels with Full SHA-256
| Label | SHA-256 |
|---|---|
| `brief8-playwright-e2e.txt` | `641798a07c490d8c5f92cacb81a58cb4eaabaf6d38682c27fd277e8bc84475f0` |
| `brief8-flag-off-check.txt` | `5c6853cd85ec5df6d0bac9a8c591044551fc23e8bc2be0ef3ddd6adc9d1022fc` |
| `migration-neon-copy-replay.txt` | `67032d2d4c2dfc17b4fe06e693e6403a9e729068b8fb11c4db8067f7b47bc1ea` |
| `oauth-security-tests.txt` | `86fb8c214c475df628077fd1f44d3b5aa92e9d99b07670ab0e4e8ac825abb62e` |
| `prod-csp-headers.txt` | `faf77907a735790dc0642d1c5e63c6d5f574b2f747fb06d4e0209495702acc4d` |
| `editorial-table-v3.txt` | `058b311bda32f8591d70f24a4b135ec5fc0d789f526a6d08f3f5fe57eb84e77d` |
| `prisma-migrate-diff-check.txt` | `1bbc0e8ec86aeb44919a2cfd8c2ebbc86a10ce597c48307eb4aca6d6051087bf` |
| `rollback-sql-verify.txt` | `22e905638b2788aba457955ca0e1a05be9909d6513d983208e43cd572bc73513` |
| `e2e-neon-copy-check.txt` | `f441e82b742bb5f1ac4f13a78b3be7331236c086f254a268ef842d84301958fe` |
| `flag-off-u2-skills.png` | `b8899f24fdd636bfeb2586a7a58b1ba6fabae8a1359915484a6d4d4f2f44c0dd` |
| `flag-off-u3-skills.png` | `9ba5ba05fbdcaea1b979c01513802f0530eafea927ae3cf5f80850029460c28d` |

## Known Gaps
- Sidebar PNGs: visually identical in cropped aside area; DOM text saved in `v2-u*-sidebar-badge.txt` proves count parity.
- CSP: `script-src` includes `'unsafe-inline'`; #39 cited production headers and noted policy is non-strict.
- Health polling: server-side `latencyMs` observed was 1744ms (250ms was boundary threshold); #24 corrected.
- Pre-existing schema artifacts: `prisma migrate diff` reports 2 pre-existing index/default diffs; V2 models have 0 drift.

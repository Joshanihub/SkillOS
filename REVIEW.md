# Brief 8 — Updates System V2: Review Summary

## What Changed
- `platform/src/lib/new-badge-pure.ts` & `section-updates.ts`: V2 badge logic with floor/14d age gate; test fixture filtering removed from prod code.
- `platform/src/app/api/user/new-content/route.ts` & `/skills/page.tsx`: Nav & badge parity using `baselineAt`/`firstPublishedAt`.
- `platform/prisma/migrations/20261111000000_updates_system_v2`: Prisma migration with git dates & cursor backfill.
- `platform/scripts/run-brief8-playwright-e2e.mjs`: Extended positive-path & dwell E2E covering all header/sidebar badges.
- `docs/changelog-editorial-proposal.md`: 41-row audit table (7 PUBLIC / 34 INTERNAL; arithmetic reconciled).
- `docs/updates-system-design.md`: Documented verified rollback policy: "rollback = flag off, keep columns".

## Evidence Labels with Full SHA-256
| Label | SHA-256 |
|---|---|
| `select-string-e2e-test.txt` | `ef5ed752eadc242d4389e83d2c67a17a71d7a527358da1a9e4d315075e5684b8` |
| `brief8-playwright-e2e.txt` | `b8a51012c427cb80453c3b4fe162a3b397d746ce6e2a28897970a71e041a92a4` |
| `brief8-flag-off-check.txt` | `5c6853cd85ec5df6d0bac9a8c591044551fc23e8bc2be0ef3ddd6adc9d1022fc` |
| `editorial-table-v3.txt` | `2a48ea88cc4d260f60a0b2e0997d8c3da56d72218c9c6d829e2538c185198378` |
| `migration-neon-copy-replay.txt` | `1a1a0ff46fa6f4da296f3cfdb103aba7651d964ae852d50b1bf6b33eda74f649` |
| `prisma-migrate-status-neon-copy.txt` | `bdcce69b1a989579efdb00a9265c94c8098bbcde9ea8c574683c57d94cfac1d3` |
| `rollback-honesty-check.txt` | `0b47393166c8f9cc60d0f59bec92844b594f6f9138c1b80a208e1552a461b9a4` |
| `oauth-security-tests.txt` | `86fb8c214c475df628077fd1f44d3b5aa92e9d99b07670ab0e4e8ac825abb62e` |
| `prod-csp-headers.txt` | `faf77907a735790dc0642d1c5e63c6d5f574b2f747fb06d4e0209495702acc4d` |
| `v2-u2-skills.png` | `772097f2ff412148cc0c821a6b45db312c82430aa84a3b66c8ce1643068e6d48` |
| `v2-u2-sidebar.png` | `7445d7516c55b31b7df3d0a43a51b5e8f567bbb04704a0aba48ed1d6efa5c81a` |

## Known Gaps
- Rollback: Dropping columns breaks Prisma queries on the new build; documented rule: "rollback = flag off, keep columns".
- Item #41: Evidence checks registry file hashes only, not semantic frontmatter (`alignment-guardian` has invalid `access_level`).
- Item #39: Production CSP includes `'unsafe-inline'` in `script-src` (not strict CSP); classified as INTERNAL.
- Item #29: Health payload verified against actual fields (`status`, `version`, `database`, `registry`, etc.); no memory/uptime.
- Item #31: Tested via 14 RFC unit/integration tests; not exercised against live 3rd-party OAuth provider.

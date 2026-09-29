# SkillOS Labs Inc capability assurance policy

Status: **active engineering policy**. This policy governs what SkillOS Labs Inc may claim about a capability.

## The problem this prevents

An endpoint can return `200`, a UI can show a green badge, and a static validator can find thirteen headings while the underlying capability is unavailable, unsafe, or uses fabricated evidence. Those are false positives, not partial success.

The September 29, 2026 black-box audit demonstrated this failure mode: skill discovery worked while activation failed, a structural SDS check looked like a security verdict, a missing provider was being converted into a deterministic evaluation result, and health did not prove the same dependency path that activation used.

## Claim states

Every public, sales, documentation, dashboard, or API capability claim must use one of these states:

| State | Meaning | Minimum proof |
| --- | --- | --- |
| `VERIFIED` | The stated behavior passed an automated test against its real implementation path. | Named test, date, commit, and scope. |
| `PARTIAL` | A defined subset works; the unsupported subset is named at the call site. | Test evidence for the subset and an explicit boundary. |
| `INCONCLUSIVE` | Evidence is insufficient, a provider is unavailable, or an external dependency was not independently tested. | Reason and next verification step. |
| `UNAVAILABLE` | The capability cannot run safely in this environment. | Typed failure; never a synthetic result. |
| `FAILED` | A tested behavior violated its contract. | Failure evidence, impact, owner, and remediation status. |

`PASS` applies only to a narrowly named test or gate. It is never a platform-wide certification.

## Non-negotiable rules

1. No provider, connector, workflow, evaluation, research, or security result may be simulated in a production route.
2. Health checks must exercise the dependency path the user relies on. Database connectivity alone cannot certify MCP activation.
3. A classifier or structural checker must name what it checks. It may not be called a security, quality, or model-validation certificate if it only checks shape.
4. External skills remain `untrusted_external_artifact` until automated evidence and human review are retained. Clean automation permits review; it never proves safety.
5. Versioned published content is loaded from its immutable artifact, with a SHA-256 fingerprint. Mutable operational metadata may govern access but cannot silently replace the artifact.
6. Provider and verifier outages must result in `INCONCLUSIVE` or `UNAVAILABLE`, never `PASS`, `FAIL`, or a score that implies an execution happened.
7. A release is not certified by CI alone. Vercel deployment, managed database, OAuth, billing, MCP clients, and third-party connectors require post-deploy evidence in their own environments.

## Current evidence gates

The repository workflow `.github/workflows/platform-evidence.yml` runs the reviewed dependency install, production dependency audit, TypeScript check, canonical artifact check, MCP contract tests, DCS tests, and SSRF tests. Vercel separately builds the production application.

At the time this policy was written, the locally verified evidence is:

| Surface | Evidence | State |
| --- | --- | --- |
| Vercel-equivalent production build | `npm run build` exited 0 on Node 24.16.0. | `VERIFIED locally` |
| Registry artifacts | 50 artifacts resolve by public slug and have substantive content. | `VERIFIED locally` |
| MCP gateway contracts | 26 route tests passed, including public/authenticated boundaries and unavailable evaluation semantics. | `VERIFIED locally` |
| MCP configuration export | 2 route tests confirm the exported remote configuration contains neither a shared server token nor unverified local connector entries. | `VERIFIED locally` |
| DCS validation | 13 tests passed, including floating-model rejection and signed-document handling. | `VERIFIED locally` |
| SSRF guard | 7 tests passed. | `VERIFIED locally` |
| Cross-model evaluation | 3 no-fabrication tests passed. Provider-backed quality remains unverified without configured providers. | `PARTIAL` |
| Live deployment and external agent clients | Not retested after these source changes. | `INCONCLUSIVE` |

## Required release evidence

For any public claim that an agent integration is ready, attach a release record containing:

1. commit SHA and immutable artifact hash;
2. exact test commands and their counts;
3. Vercel deployment URL and successful build ID;
4. one authenticated activation through the deployed MCP endpoint;
5. one negative authorization test (wrong scope, expired key, or forbidden operation);
6. provider/connector status with timestamp, or an explicit `UNAVAILABLE` state;
7. human release owner sign-off.

Missing evidence means `INCONCLUSIVE`.

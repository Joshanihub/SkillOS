# Decision Accountability

## Status

`DecisionRecord` is implemented in the platform schema, with private admin APIs and an owner dashboard at `/admin/decisions`.

This is a persistence and accountability feature. It does not create AI recommendations, run a Boardroom model, or decide whether a human action was correct. Those integrations must submit actual recommendation evidence to this record; absent evidence remains unrecorded or inconclusive.

## Data ownership and privacy

`DecisionRecord` is owned by the platform database. It stores the complete AI recommendation, source references, warnings, human decision, outcome evidence, and later review notes. These fields are administrator-only and are not included in the public `/governance` log.

The public governance log contains only its normal redacted audit-event summary. It must not expose decision context, AI reasoning, human identity, outcome narrative, or source references.

## Required sequence

1. A privileged workflow obtains a real AI recommendation and evidence.
2. It calls `POST /api/decisions` before finalizing the human decision.
3. An administrator supplies the final human decision. When it differs from the AI recommendation, `statedReason` must contain at least 50 characters.
4. When a real outcome is known, an administrator calls `POST /api/decisions/{id}/outcome` once.
5. If the outcome needs a later review, an administrator calls `PATCH /api/decisions/{id}/outcome` once with a substantive review note. This cannot change the outcome.
6. The system writes an `AdminAuditLog` entry in the same transaction as each successful creation, outcome, or review record.

Both write operations require a caller-provided idempotency key. A retry using the same key returns the stored record; a different key cannot replace an already-recorded outcome.

## API contract

All error responses use the platform error shape:

```json
{ "error": "Human-readable message", "code": "SCREAMING_SNAKE_CASE" }
```

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `POST /api/decisions` | Admin | Persist a consequential decision with AI and human evidence. |
| `GET /api/decisions?limit=25` | Admin | Read the latest private records, maximum 100. |
| `POST /api/decisions/{id}/outcome` | Admin | Record one observed outcome and its accountability triggers. |
| `PATCH /api/decisions/{id}/outcome` | Admin | Complete one later review without changing the outcome. |
| `GET /api/decisions/summary` | Admin | Read aggregate counts and evidence-gated calibration. |

`aiEvidenceCited` stores source references, not copied source content. Input limits are enforced by Zod at the HTTP boundary.

## Accountability and calibration

The system records four states only when the outcome evidence supports them:

| Human decision | Observed outcome | Classification | Review trigger |
| --- | --- | --- | --- |
| Aligned with AI | Both were correct | `ALIGNED_CORRECT` | None |
| Aligned with AI | Both were incorrect | `ALIGNED_INCORRECT` | AI reasoning review |
| Overrode AI | Human correct, AI incorrect | `OVERRIDE_CORRECT` | AI reasoning review |
| Overrode AI | Human incorrect, AI correct | `OVERRIDE_INCORRECT` | Human-decision review |

If correctness is unavailable, contradictory, or otherwise insufficient, classification is `INCONCLUSIVE`. The system does not estimate a winner.

Calibration percentages are hidden until the relevant HIGH, MEDIUM, or LOW confidence band has at least 50 evaluated AI outcomes. Until then, the summary returns `INSUFFICIENT_EVIDENCE` and `accuracyPercent: null`.

## Deployment procedure

1. Confirm the deployment database target and take a backup according to the environment runbook.
2. Generate and review the Prisma migration from `platform`:

   ```powershell
   npx.cmd prisma migrate dev --name add-decision-accountability
   ```

3. Apply the reviewed migration through the production deployment process; do not use `prisma db push` against production.
4. Run the feature tests and production build:

   ```powershell
   npm.cmd run test:decision-accountability
   npm.cmd run build
   ```

5. With a configured administrator account, create a test decision using non-sensitive test evidence, verify its audit entry, record its outcome, then remove only the test environment database—not production records.

## Persistent integration database

`platform/docker-compose.integration.yml` defines the local-only, persistent integration database. It binds only to `127.0.0.1:54329` and persists data in the named Docker volume `skillos_integration_postgres_v1`.

Its password and connection string belong to the Windows user's environment, never to Git. `platform/scripts/use-integration-db.ps1` loads `SKILLOS_INTEGRATION_DATABASE_URL` into its child process as `DATABASE_URL`, without printing it. Use that helper for integration-only Prisma commands.

This environment is for sanitized test records and schema verification. It is not production, must not contain user data or provider credentials, and is not a substitute for a reviewed production migration.

Start it in a later session with:

```powershell
cd C:\Dev\SkillOS Labs Inc\platform
npm.cmd run db:integration:start
```

The helper reads the stored Windows user credential, starts only this Docker service, and preserves the named volume. It does not reset, migrate, or delete data.

Run the persistent-database verification with:

```powershell
cd C:\Dev\SkillOS Labs Inc\platform
npm.cmd run test:decision-accountability:integration
```

The verifier creates a generated `example.invalid` administrator and decision record, confirms creation/outcome audit entries and the outcome compare-and-set guard, then removes only those generated rows. The database service, volume, schema, and its other integration data remain stored for later sessions.

## Operational signals

- API route failures log a sanitized operation name and error type, never request bodies or source material.
- `DECISION_STORAGE_UNAVAILABLE` means persistent accountability state could not be read or written; the caller must not proceed as though it was recorded.
- Any `OUTCOME_ALREADY_RECORDED` response is expected protection against rewriting historical outcome evidence.
- The owner dashboard explicitly reports unavailable storage instead of treating an error as zero decisions.

# Project Intelligence Documents

## Status

SkillOS Labs Inc stores user-scoped, append-only Project Intelligence Document (PID) snapshots in `ProjectIntelligenceRecord`. A snapshot contains only the caller's accessible `MemoryRecord` entries, their recorded `DecisionRecord` entries, and source-record metadata.

It is not an AI-generated verdict and does not infer unrecorded facts or outcomes. A missing decision outcome remains `PENDING_OUTCOME`; a recorded outcome without correctness remains `INCONCLUSIVE`.

## API

| Endpoint | Access | Behavior |
| --- | --- | --- |
| `GET /api/project-intelligence/current` | Authenticated user | Returns the caller's latest snapshot or `pid: null`. |
| `POST /api/project-intelligence/refresh` | Authenticated user | Creates one immutable snapshot from current records. Requires an idempotency key. |

All API errors follow `{ error, code }`. A collision with another user's idempotency key returns `IDEMPOTENCY_KEY_CONFLICT`; it never reveals that user's snapshot.

## Session protocol

1. At the beginning of a session, read `GET /api/project-intelligence/current`.
2. Verify the underlying source records before relying on a PID statement.
3. Record material memory and consequential decisions through their owning workflows.
4. At session end, call the refresh endpoint with a new idempotency key to append a snapshot.

The dashboard exposes this local protocol at `/dashboard/memory`.

## External project knowledge

Claude/Codex project-knowledge pinning is `PROVIDER_NOT_CONFIGURED`. SkillOS Labs Inc has no configured provider credential or API contract to push snapshots to either system, so no external synchronization is attempted or claimed. A future connector must authenticate separately, preserve the snapshot source references, be idempotent, and report a structured provider error on failure.

## Integration verification

After the local integration database is started and schema-synchronized, run:

```powershell
cd C:\Dev\SkillOS Labs Inc\platform
npm.cmd run test:project-intelligence:integration
```

The verifier creates generated `example.invalid` users, a private memory record, and a PID snapshot. It proves owner-scoped reads and unique idempotency, then removes only its generated rows.

# Production MCP Tool Conformance Snapshot

**Status:** DRAFT — PARTIAL LIVE AUDIT
**Owner:** Builder
**Date:** 2026-10-25
**Evidence window:** Production Streamable HTTP, approximately 20:08–20:13 UTC
**Inspected source commit:** `31d9b92` on local `main`
**Deployed Git SHA:** UNVERIFIED

This is a direct-call inventory, not a claim that every registered operation conforms. Calls used the real authenticated production MCP endpoint. No mock transport was used for this snapshot. A non-error response proves only that this individual call returned without an MCP tool error; it does not prove authorization for other identities, complete output correctness, provider behavior, or failure handling.

## Reconciled counts

- Production `tools/list`: **49 MCP tools**.
- Production conformance inventory: **49 tools + 2 adapters = 51 entries** (`github`, `oauth-oidc-bridge`).
- Production `GET /api/conformance/matrix` and `conformance_status`: **0 VERIFIED, 0 PARTIAL, 0 UNAVAILABLE, 51 UNVERIFIED**. The route currently constructs every row as `UNVERIFIED`; no passing run-specific release evidence is recorded.
- Production `list_skills`: **54 active skill records**, returned in one text content block. The reported one-skill result is not reproduced by the live server response. Client-side rendering/counting remains unverified.

## Direct production call dispositions

For calls that returned without a tool error, the live caller was recognized as `platform_owner` with Enterprise plan metadata. This is the only tested identity in this snapshot. No unauthenticated, expired-token, insufficient-scope, ordinary-user, wrong-owner, or wrong-tenant negative call was made. Authorization requirements for uninvoked tools are therefore `UNVERIFIED`, even where the operation name suggests a likely scope. Error handling is also `UNVERIFIED`: successful responses do not establish behavior for invalid input, provider failure, timeout, or partial failure. No test in this snapshot promoted a tool to `VERIFIED`.

| Tool | Production call | Result observed | What this does not prove |
|---|---|---|---|
| `list_skills` | Called with default filters | No tool error; one text block contained all 54 active skill rows | Structured output is not deployed; external client display behavior is unknown |
| `activate_skill` | Called earlier in this audit window | Canonical artifact returned successfully; one production activation quota unit was consumed | Meaningful model execution, OAuth caller behavior, or other entitlements |
| `get_skill_info` | Called with `codebase_audit_before_build` | No tool error; metadata response returned | Every skill and failure path |
| `system_health` | Called with the authenticated production identity | No tool error; health evidence returned | All health sub-checks or the authenticated browser banner |
| `list_connectors` | Read-only call | No tool error; response returned | Provider credentials or connector health |
| `connector_status` | Read-only call | No tool error; empty active-connector status list | Provider reachability; the catalog response was not fully reviewed |
| `list_agents` | Owner-scoped read | No tool error; “No agents found” response | Agent create, execution, pause, resume, termination, or tenant isolation |
| `workflow_list` | Owner-scoped read | No tool error; workflow response returned | Workflow creation, approval, execution, retry, or isolation |
| `get_skill_routing` | Read-only query | No tool error; routing response returned | Routing quality across representative and adversarial queries |
| `provenance_verify` | Read-only verification call | No tool error; response returned | Provenance behavior for all artifacts or tampered inputs |
| `skill_version_history` | Read-only lookup | No tool error; response returned | Completeness of version history or unavailable-record behavior |
| `conformance_status` | Read-only inventory call | No tool error; reports all 51 entries `UNVERIFIED` | Any individual tool’s conformance |

### Authorization and error-path disposition

| Requirement | Evidence | Status |
|---|---|---|
| Authenticated production transport | Streamable HTTP handshake and listed calls succeeded using the configured workspace SkillOS API identity | RESPONDED for this identity |
| Caller authorization policy | Caller was identified as `platform_owner` / Enterprise; no alternate identity or deny-case was exercised | UNVERIFIED beyond this caller |
| Tenant isolation | No second tenant or wrong-owner resource was used | UNVERIFIED |
| Invalid-argument behavior | No deliberately invalid tool arguments were sent | UNVERIFIED |
| Provider/dependency failure mapping | No provider failure was induced | UNVERIFIED |
| Timeout, retry, cancellation, partial failure | Not exercised | UNVERIFIED |
| Mutation authorization and idempotency | Mutating tools were intentionally not run | UNVERIFIED |

The public `/api/conformance/matrix` is not a test runner. Source inspection shows its checks and entries default to `UNVERIFIED`; the run endpoint hashes client-submitted declarations and explicitly reports zero evaluated checks. This prevents client claims from creating a false `VERIFIED` result, but it also means run evidence is not yet captured or persisted by a trusted executor.

The remaining 37 MCP tools were registered but not invoked in this snapshot. The two adapters were listed but not exercised. The complete names below came from the live `tools/list` response; `NOT RUN` means no production execution evidence was collected here.

**Per-entry final status:** every one of the 49 tools and two adapters remains `UNVERIFIED` in the production conformance matrix. “Called — response observed” records a single execution outcome only; it is not a `VERIFIED` conformance result. This snapshot does not validate every input schema/required-parameter contract from `tools/list`, nor does it derive each uninvoked tool's authorization policy from source. Those checks remain open and are not inferred from tool names.

## Complete live registration disposition

| MCP tool | Live registration | Production execution in this snapshot |
|---|---|---|
| `list_skills` | Yes | Called — response observed |
| `activate_skill` | Yes | Called — activation returned; quota consumed |
| `get_skill_info` | Yes | Called — response observed |
| `chain_skills` | Yes | NOT RUN |
| `create_workflow` | Yes | NOT RUN |
| `get_skill_routing` | Yes | Called — response observed |
| `list_connectors` | Yes | Called — response observed |
| `test_connector` | Yes | NOT RUN — provider call not needed for this snapshot |
| `connector_status` | Yes | Called — empty active status list |
| `create_agent` | Yes | NOT RUN — creates persistent data |
| `list_agents` | Yes | Called — no agent seats found |
| `execute_agent` | Yes | NOT RUN — queues externally processed work and may incur cost |
| `get_agent_status` | Yes | NOT RUN — no owned execution ID supplied |
| `pause_agent` | Yes | NOT RUN — changes execution state |
| `resume_agent` | Yes | NOT RUN — may invoke a provider again |
| `terminate_agent` | Yes | NOT RUN — changes execution state |
| `get_agent_logs` | Yes | NOT RUN — no owned execution ID supplied |
| `workflow_list` | Yes | Called — response observed |
| `workflow_trigger` | Yes | NOT RUN — queues durable work |
| `knowledge_query` | Yes | NOT RUN — reads private account knowledge |
| `knowledge_add` | Yes | NOT RUN — persists content and may crawl a URL |
| `knowledge_share` | Yes | NOT RUN — persists/share-scopes content |
| `research_query` | Yes | NOT RUN — sends a question to an external provider |
| `org_members` | Yes | NOT RUN — reads organization membership data |
| `decision_log` | Yes | NOT RUN — records a governance decision |
| `boardroom_submit` | Yes | NOT RUN — creates a governance record |
| `decision_outcome` | Yes | NOT RUN — creates an outcome record |
| `alignment_calibration` | Yes | NOT RUN — reads private decision metrics |
| `provenance_verify` | Yes | Called — response observed |
| `audit_log` | Yes | NOT RUN — reads audit history |
| `marketplace_search` | Yes | NOT RUN |
| `user_context` | Yes | NOT RUN — reads account and key-scope metadata |
| `knowledge_crawl` | Yes | NOT RUN — external crawl and persistent ingestion |
| `research_share` | Yes | NOT RUN — persists research content |
| `skill_publish` | Yes | NOT RUN — publication operation |
| `skill_validate` | Yes | NOT RUN through production MCP |
| `skill_contribute` | Yes | NOT RUN — creates a contribution record |
| `skill_evaluate` | Yes | NOT RUN — invokes a model and persists evidence |
| `skill_version_history` | Yes | Called — response observed |
| `workflow_pause` | Yes | NOT RUN — changes workflow state |
| `workflow_approve` | Yes | NOT RUN — changes an approval state |
| `workflow_run_status` | Yes | NOT RUN — no run ID supplied |
| `memory_search` | Yes | NOT RUN — reads private owner memory |
| `knowledge_search` | Yes | NOT RUN — searches stored knowledge |
| `decision_history` | Yes | NOT RUN — reads private decision history |
| `deployment_validate` | Yes | NOT RUN through production MCP |
| `system_health` | Yes | Called — response observed |
| `policy_authorize` | Yes | NOT RUN — no valid Agent Passport supplied |
| `conformance_status` | Yes | Called — all entries reported `UNVERIFIED` |

| Adapter | In conformance inventory | Provider execution |
|---|---|---|
| `github` | Yes | NOT RUN |
| `oauth-oidc-bridge` | Yes | NOT RUN |

## Release boundary

The production public health endpoint returned `healthy`, with database connected, registry/catalog available, CAS `reachable`, and no degraded service at `2026-10-25T20:08:38.529Z`. CAS reachability is a bucket-list probe only. No production CAS object was written. The production object write, cold read, digest verification, and cleanup path remains unverified.

The local runtime change that adds `structuredContent` to `list_skills` is committed locally in `31d9b92`, but is not deployed. Production still returns text-only listing output. No production configuration, database, billing state, or deployment was changed for this audit snapshot.

## Acceptance status

**Overall MCP verdict: OPERATIONAL WITH LIMITATIONS.** Authenticated production MCP calls and the live catalog response work for the calls listed above. The 49-tool surface is not fully conformance-tested, none of the 51 inventory entries has a recorded passing release result, CAS CRUD is unverified in the deployed function, and authorization/tenant-isolation behavior is not established across the full tool surface.

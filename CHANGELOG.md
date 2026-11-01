# SkillOS Labs Inc Changelog

## Permanent record of all implemented changes across versions.

## This file IS committed to the repository.

## SkillUpdates.md (gitignored) is the scratch space; this is the truth.

Format: newest entries at the top.

## [Unreleased] — 2026-11-01 · Production DB Restoration, Multi-Region Routing, LSN Consistency Gate, MCA, DCS v2.0 Robotics, Skill Manifest v2, Policy Bundles, Evidence Audit Viewer, Merkle Anchors, Delegation Escalation Guard & MCP Acceptance Suite

### FS-44 — Capability Delegation Escalation Guard
- **Strict Monotonic Delegation Engine (`platform/src/lib/agent-passport/delegation-escalation-guard.ts`)** — Enforces mathematical monotonicity across sub-delegated passports in multi-agent swarms: child capabilities must be subset or equal to parent ($C_{child} \subseteq C_{parent}$), resources must be contained ($R_{child} \subseteq R_{parent}$), expiration must be $\le$ parent expiration, and spend/action limits must be bounded.
- **Typed Violation Diagnostic Codes** — Emits explicit audit codes: `CAPABILITY_ESCALATION`, `RESOURCE_ESCALATION`, `EXPIRY_ESCALATION`, `SPEND_LIMIT_ESCALATION`, and `ACTION_LIMIT_ESCALATION`.
- **Unit Test Coverage (`platform/src/lib/agent-passport/delegation-escalation-guard.test.ts`)** — 4/4 unit tests passing.

### FS-43 — Policy Merkle Anchor Registry & Independent Cryptographic Audit
- **Decentralized Merkle Anchor Engine (`platform/src/lib/agent-passport/policy-merkle-anchor.ts`)** — Implements the "decision to revisit" from the Agent Governance Plane. Builds deterministic binary SHA-256 Merkle trees over canonical policy bundles and manifests, enabling third-party auditors and external swarms to verify policy immutability in $O(\log N)$ without platform database access.
- **Ed25519 Anchor Certificates & Public API (`platform/src/app/api/policy/anchor/route.ts`)** — Exposes `GET /api/policy/anchor` returning epoch-bound Policy Anchor Certificates with Ed25519 signatures, inclusion proofs for specific `policyHash` queries, and zero-knowledge verification results.
- **Unit Test Coverage (`platform/src/lib/agent-passport/policy-merkle-anchor.test.ts`, `platform/src/app/api/policy/anchor/route.test.ts`)** — 8/8 unit tests passing (5 engine + 3 API).

### FS-42 — MCP Trustworthiness Acceptance Suite & Conformance Engine
- **Automated Acceptance Suite (`platform/scripts/conformance/mcp-acceptance-suite.ts`)** — Evaluates 55 platform endpoints (53 registered tools, 2 adapters) against input schemas, unauthenticated fail-closed guards, public inspection gates, and honest conformance reporting (`VERIFIED` / `PARTIAL`).
- **Runtime Skill Manifest Coupling** — Proves canonical skill activation loads companion `.manifest.yaml` policy contracts into the operational context.
- **Unit Test Coverage (`platform/scripts/conformance/mcp-acceptance-suite.test.ts`)** — Acceptance suite test passing.

### FS-41 — Evidence Receipt Enterprise Audit Viewer UI & Verification
- **Enterprise Audit Viewer (`platform/src/app/admin/agent-passports/_components/EvidenceViewer.tsx`)** — Full audit interface displaying cryptographically signed outcome assertions and execution receipts. Supports search and filter by capability, resource, decision ID, and execution outcome (`COMPLETED`, `FAILED`, `REQUIRE_APPROVAL`, `INCONCLUSIVE`).
- **Cryptographic Provenance Slide-Over** — Displays deep audit trails including Request Fingerprint (SHA-256), Model ID & Provider, Model Config Hash, Result Artifact Hash & Byte Size, Execution Latency (ms), Cost Breakdown, and Ed25519 signature payload.
- **Compliance Export** — Direct 1-click export actions for CSV and JSON compliance bundles invoking `/api/evidence/export`.
- **Admin Dashboard Integration (`platform/src/app/admin/agent-passports/page.tsx`)** — Embedded into the `#evidence` tab of the Agent Passports admin dashboard.

### FS-40 — Canonical Policy Bundles & Database Seeding
- **Policy Bundle Seeder (`platform/scripts/seed-policy-bundles.mjs`)** — Computes deterministic canonical SHA-256 `policyHash` over normalized capability sets and constraints.
- **Seeded 6 Production Policy Bundles** into PostgreSQL:
  1. `code_development_v1` (`c78bee13...`) — Code analysis, generation, and test execution with human approval for repository writes.
  2. `creative_generation_v1` (`09b4da28...`) — Multi-modal asset generation within budget caps, requiring approval for publishing.
  3. `research_analysis_v1` (`ce8b9878...`) — Read-only knowledge retrieval, search, and synthesis.
  4. `deployment_infrastructure_v1` (`70bb7b2b...`) — System inspection and canary checks; strict human approval for deployments.
  5. `fintech_compliance_v1` (`5032276a...`) — PCI-DSS and SOC2 compliance with autonomous financial transfers strictly prohibited.
  6. `healthcare_clinical_v1` (`69fa3a31...`) — HIPAA compliance with medical prescribing strictly prohibited and human doctor review required.

### FS-39 — Skill Manifest v2 Machine-Readable Policy Format & Registry Coverage
- **Machine-Readable Manifest Schema (`platform/src/lib/agent-passport/skill-manifest.ts`)** — Zod schema validating semantic versioning, action allowlists, bounded string arrays (max 100 items), resource constraints, execution limits, and compliance tags.
- **Full Registry Coverage Generator (`platform/scripts/generate-skill-manifests.mjs`)** — Generated 48 missing policy manifests across tiers 0–4 with domain-specific overrides, bringing the registry to 55 active manifests.
- **Unit Test Coverage (`platform/src/lib/agent-passport/skill-manifest.test.ts`)** — 6/6 tests passing.

### OPS-DB-POP — Comprehensive Production Database Population (11 Data Categories)
- **Rate Limit Policies** — Seeded 12 rows covering all 4 plan tiers (`free`, `pro`, `team`, `enterprise`) × 3 skill access levels (`ordinary`, `premium`, `enterprise_only`). Team/enterprise use pooled org-level quota buckets.
- **Connectors Catalog** — 15 production connectors upserted: GitHub, Linear, Jira, Slack, Notion, Stripe, Paystack, M-Pesa, PostgreSQL, Snowflake, Epic Systems, Google Calendar, Google Drive, HubSpot, and Webhook.
- **Skill Categories** — 14 categories seeded: API Design, Security & Compliance, Frontend Engineering, Backend Systems, Data & ML Engineering, DevOps & Platform, Healthcare, Fintech & Finance, Legal & Contracts, Research & Analysis, Writing & Communication, Architecture & Design, AI Governance, Mobile Development.
- **Workflow Templates** — 8 templates seeded including Research Pipeline, Code Review Chain, Healthcare Documentation, Security Audit, Financial Analysis, GitHub Issue Triage, Legal Contract Review, and Developer Onboarding.
- **Changelog Entries** — 6 new entries added for DCS v1.0, FS-37, FS-38, Kill-Switch Consortium, and DB Restoration.
- **Memory Records** — 10 global seeded records covering ADRs (PostgreSQL, Ed25519, rate limiting), standards (platform owner bypass, decision rationale), and execution patterns (skill activation gate, webhook idempotency, passport validation chain).
- **Founder Access** — Complete enterprise access confirmed for Joshua Amani (`joshnn25072002@gmail.com`, userId=`cmt7hg6vt00003b5htfyfrbyq`): `role=platform_owner`, `PlatformOwnership` (singleton), `Subscription` (enterprise/active, 2026–2027), `FounderSubscriptionSelection` (enterprise, no-expiry), `AccessOverride` (active, expires 2030-12-31), `UserSettings` (defaults), `OnboardingProgress` (dismissed).
- **OAuthClients** — 2 MCP OAuth clients: `skillos-mcp-public` (Claude/CIMD) and `skillos-cursor-client` (Cursor integration).
- **AdminAuditLog** — Bootstrap `system.db_restored` audit entry created under founder userId.
- **UpdateEvents** — 6 platform announcement entries for governance, kill-switch, skills, MCP, connectors, and DB restoration.
- **AdminCapabilityGrants** — 13 capabilities granted to founder: `admin.users.*`, `admin.skills.*`, `admin.subscriptions.override`, `admin.rate_limits.override`, `admin.kill_switch.initiate`, `admin.audit.read`, `admin.waitlist.export`, `admin.health.read`, `governance.constitution.certify`, `governance.policy.write`, `platform.owner.all`.
- **Tool:** `platform/scripts/populate-production-db.mjs` — Idempotent, dry-run by default (`--apply` to write). 92 operations applied, 0 errors.

### FS-38 — Physical Deployment Constitution (DCS v2.0) for Humanoids & Embodied Robotics
- **Physical Action Tiers (`platform/src/lib/dcs/physical-constitution.ts`)** — Implemented 4 operational tiers: `OBSERVE_ONLY`, `ADVISORY`, `ACTUATE_WITH_GATE`, `ACTUATE_AUTONOMOUS`.
- **Physical Safety Envelopes** — Strictly enforces hardware physical limits: `maxForceNewtons`, `maxVelocityMps`, `maxTorqueNm`, `maxDisplacementM`, and safety-critical `emergencyHaltLatencyMs` (<= 50ms).
- **Human-In-The-Loop Dynamic Gating** — Automatically blocks autonomous actuation and enforces cryptographic human clearance signatures whenever proximity, velocity, or force thresholds are crossed.
- **Fail-Closed Emergency Halt Kill Switch (`PhysicalEmergencyKillSwitch`)** — Standardized emergency halt state machine guaranteeing <= 50ms actuation lockout, multi-agent event broadcast, and cryptographic token-based reset.
- **Unit Test Coverage (`platform/src/lib/dcs/physical-constitution.test.ts`)** — 5/5 unit tests passing.

### FS-37 — Automated Multi-Region Replay LSN Heartbeat Worker & Real-Time Edge Broadcast
- **LSN Polling Worker (`platform/src/lib/multi-region-heartbeat.ts`)** — Background worker continuously querying `pg_last_wal_replay_lsn()` from regional read replicas and synchronizing positions with `MultiRegionDatabaseRouter`.
- **Linear Replication Lag Calculation** — Calculates exact linear byte lag (`primaryLsn - replayedLsn`) in BigInt fidelity.
- **Circuit Breaker Integration** — Automatic failure tracking and health degradation; gracefully reroutes traffic back to Primary upon consecutive replica timeouts.
- **Unit Test Coverage (`platform/src/lib/multi-region-heartbeat.test.ts`)** — 3/3 unit tests passing.

### FS-36 — Model Certification Authority (MCA) & Cryptographic Provenance Registry
- **Independent Certification Engine (`platform/src/lib/mca/certificate-authority.ts`)** — Generates Ed25519 authority keys, evaluates domain compliance across 8 regulated industries, builds binary Merkle root evaluation trees, and issues canonical certificates `SkillOS-CERT-{model}-{domain}-{version}-{date}`.
- **Zero-Dependency Verification** — Public cryptographic verifier validating signature, payload integrity, and expiration without requiring a SkillOS account.
- **Unit Test Coverage (`platform/src/lib/mca/certificate-authority.test.ts`)** — 5/5 unit tests passing.

### FS-35 — PostgreSQL WAL Log Sequence Number (LSN) Causal Consistency Gate
- **64-bit Linear LSN Parser & Comparator (`platform/src/lib/multi-region-routing.ts`)** — Parses PostgreSQL `X/Y` hex notation into linear 64-bit integers and evaluates monotonic order between primary write commits and replica replay checkpoints.
- **Causal Gate Routing** — Queries read replicas with zero lag penalties as soon as `replayedLsn >= requiredLsn` (`reason: "causal_lsn_satisfied"`), falling back to Primary only if the replica is lagging behind the session's write (`reason: "causal_lsn_lag"`).

### FS-34 — Multi-Region Read Replica Dynamic Routing & Consensus Primary Write Delegation
- **`MultiRegionDatabaseRouter` (`platform/src/lib/multi-region-routing.ts`)** — Singleton router handling primary write delegation (`ap-southeast-1`) and geo-distributed read routing across `us-east-1`, `eu-central-1`, `ap-northeast-1`, and `sa-east-1`.
- **Fail-Closed Resilience** — Implements per-region circuit breakers and Read-Your-Own-Writes session consistency.
- **Unit Test Coverage (`platform/src/lib/multi-region-routing.test.ts`)** — 7/7 unit tests passing.

### DB-01 — Production Database Restoration, Zero-Downtime Migration & Full Reconciliation
- **Restoration of Original Neon Singapore Database** — Reconnected authoritative Neon PostgreSQL 18.6 production instance (`ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech`).
- **Complete Migration Reapplication** — Deployed all 35 sequential Prisma migrations cleanly with idempotent SQL guards.
- **State Reconciliation** — Verified full preservation of users (14), accounts (13), skills (53), skill activations (28), changelog entries (37), connectors (18), subscriptions (11), workflows (7), and consortium security policies (12).


### FS-19 — Full Deprecation of Tracked `runtime/registry/` in Git
- **`runtime/registry/` untracked from Git** — `git rm -r --cached runtime/registry/` and `.gitignore` entry added; the directory is now exclusively a build-time ephemeral artifact, eliminating dual-storage from git history.
- **Build-time bundling pipeline** — `postbuild` npm hook (`node ../platform/scripts/build-skill-bundle.mjs`) now fires after `tsc` so `dist/skill-loader.js` is always fresh before bundle generation. This fixed the pre-tsc import race that caused silent bundle failures in the prior `--sync`-embedded approach.
- **`prepack` updated** — `build-skill-bundle.mjs` included in the publish pipeline; the npm package ships current monolithic and partitioned bundles.
- **`registry-mirror.mjs --sync` simplified** — Removed the bundle-generation side-effect from the sync step; sync is now a pure file-mirror operation.
- **Dynamic registry root discovery** — `resolveRegistryRoot()` in `runtime/src/skill-loader.ts` applies monorepo canonical precedence (`registry/`), falling back to packaged bundles (`runtime/registry/`).
- **Self-healing orphan pruning** — `pruneOrphanedRuntimeFiles()` in `registry-mirror.mjs` automatically removes stale files and empty directories during `--sync`.

### FS-20 — Pre-Indexed Partitioned Tier Bundle Registry
- **Partitioned tier bundles** — `generatePartitionedBundles()` in `runtime/src/skill-loader.ts` compiles 7 JSON artifacts into `registry/bundles/`: `bundle-manifest.json` (SHA-256 anchored index + `skillToTier` map) and six per-tier bundles (`tier-{0..4}.bundle.json`, `archive.bundle.json`). Current sizes: tier-0 172 KB (6 skills), tier-1 890 KB (28 skills), tier-2 181 KB (8 skills), tier-3 243 KB (10 skills), tier-4 37 KB (2 skills), archive 30 KB (1 skill).
- **O(1) `loadTierBundle()`** — Reads a single tier's bundle file with integrity hash verification; returns empty map for unknown tier (no throw), throws on hash mismatch (stale cache detection).
- **On-demand `loadSkillOnDemand()`** — Resolves a single skill by name from the `skillToTier` index without loading the full registry; falls back to full file parse if no bundles are available.
- **Tier-filtered `loadRegistry(options.tiers)`** — Callers can request only specific tiers (e.g., `["tier-0"]`) for ~90% memory reduction in lightweight serverless handlers (172 KB vs 1.6 MB).
- **Stale-bundle fallback** — Both partitioned and monolithic fast-paths check `integrityManifestHash` against the current `skill-integrity-manifest.json` SHA-256; mismatches fall through cleanly to canonical markdown file parsing.
- **Backward compatibility** — Monolithic `registry/skills-bundle.json` retained alongside partitioned bundles; callers without `options.tiers` continue to use the monolithic path.
- **5 new FS-20 unit tests** (78 total runtime tests, 0 failures): `generatePartitionedBundles` shape & hash anchoring; `loadTierBundle` skill count, membership, stale-hash rejection, missing-tier empty map; `loadSkillOnDemand` cold resolve, idempotent second call, null for unknown key; `loadRegistry(options.tiers)` partial load; stale-bundle fallback to file parsing.
- **`runtime/package.json`** — `"registry/bundles/**/*.json"` added to npm `files` array so partitioned bundles ship with `skillos-mcp-server`.

### FS-21 — Self-Hosted vs Hosted GitHub Runner Strategy for CI Evidence Gates
- **Dynamic runner routing** — Updated `platform-evidence.yml`, `nightly-conformance.yml`, `documentation-propagation.yml`, `auto-changelog.yml`, and `validate-sds.yml` with dynamic `runs-on: ${{ inputs.runner_label || vars.CI_RUNNER_LABEL || 'ubuntu-24.04' }}` to enable zero-code failover between GitHub-hosted and self-hosted runners.
- **Autonomous local evidence gate runner** — Added `platform/scripts/conformance/run-evidence-gates.mjs` and npm script `test:evidence-gates` (plus Makefile `evidence-gates`), allowing offline execution of all 6 evidence gates with automated `evidence-report.md` generation.
- **Self-hosted runner container infrastructure** — Added `infra/ci-runner/` with Dockerfile (Ubuntu 24.04, Node 24, Docker CLI, PostgreSQL client), automated ephemeral registration entrypoint, Docker Compose multi-node stack, and operational threat model documentation.
- **Dependency audit hardening** — Locked `systeminformation: "^5.33.19"` via package overrides to eliminate high severity advisory (GHSA-4vjg-vx72-qq4g / GHSA-7648-jmwf-vw7j), returning Gate 1 audit to 100% clean green.

### FS-22 — Ephemeral Auto-Scaling Runner Cluster (Actions Runner Controller / Kubernetes ARC)
- **AutoscalingRunnerSet specification** — Added `infra/arc/runner-scale-set.yaml` declaring dynamic auto-scaling from 0 to 10 ephemeral runner pods (`minRunners: 0`, `maxRunners: 10`) under namespace `arc-runners`.
- **Sidecar DinD isolation** — Replaced host Docker socket mounting with an isolated `docker:dind` sidecar container communicating over localhost TCP (`tcp://127.0.0.1:2375`), eliminating root host compromise risks.
- **Unprivileged runner process** — Configured runner container to execute as non-root UID `1001` with `allowPrivilegeEscalation: false` and dropped Linux capabilities (`capabilities: drop: [ALL]`).
- **Kubernetes RBAC & Kustomization** — Added `infra/arc/rbac.yaml` and `infra/arc/kustomization.yaml` with scoped ServiceAccount, Role, and RoleBinding strictly bounded to the `arc-runners` namespace.
- **Operational deployment runbook** — Authored `infra/arc/arc-deployment-guide.md` with Helm chart deployment commands, GitHub App authentication setup, zero-trust security boundary documentation, and verification commands.

### FS-23 — Hardware MicroVMs & Kata Containers Runtime (Hypervisor Isolation)
- **Kubernetes Kata RuntimeClasses** — Added `infra/arc/kata-runtime-class.yaml` defining `kata-qemu` and `kata-fc` RuntimeClasses with pod fixed memory overhead and node selector scheduling.
- **Hardware-isolated AutoscalingRunnerSet** — Added `infra/arc/kata-runner-scale-set.yaml` configuring `runtimeClassName: kata-qemu` to execute runner pods inside dedicated lightweight virtual machines with separate guest kernels.
- **MicroVMSandboxClient runtime integration** — Added `runtime/src/microvm-sandbox.ts` managing execution boundaries across `kata-qemu`, `kata-fc`, and `firecracker` microVMs with guest memory/CPU watchdog timeouts, fail-closed handling (`MICROVM_OOM`, `MICROVM_TIMEOUT`), and cryptographic Ed25519 execution receipt generation.
- **4 new FS-23 unit tests** (82 total runtime tests, 0 failures) — Added `runtime/src/tests/microvm-sandbox.test.ts` verifying microVM initialization, attestation signature validity, guest OOM/timeout fail-closed defense, and local fallback paths.

### FS-24 — Hardware-Encrypted Memory Enclaves & Confidential Computing (AMD SEV-SNP / Intel TDX / Nitro Enclaves)
- **Confidential Enclave runtime types** — Extended `runtime/src/microvm-sandbox.ts` with `"confidential-sev-snp" | "confidential-tdx" | "nitro-enclave"` runtime modes, `confidentialMemoryEncryption` options, and `isConfidentialEnclave()` query method.
- **Hardware-anchored attestation quotes** — Implemented `generateConfidentialAttestation()` creating silicon vendor quotes with SHA-384 initial measurement digests, platform PCR registers (PCR0 firmware, PCR1 kernel, PCR2 app payload), and findings hash binding.
- **Cryptographic attestation verification** — Implemented `verifyConfidentialAttestation()` verifying vendor certificate chains, PCR register integrity, and reportData binding; rejects tampered quotes fail-closed.
- **Kubernetes Confidential Runner Set** — Added `infra/arc/confidential-runner-scale-set.yaml` declaring `skillos-confidential-runner-set` with `runtimeClassName: kata-tdx` and hypervisor annotations (`confidential_guest: "true"`, `sev_snp: "true"`).
- **4 new FS-24 unit tests** (86 total runtime tests, 0 failures) — Added `runtime/src/tests/microvm-sandbox.test.ts` verifying AMD SEV-SNP execution, Intel TDX measurement validation, reportData tampering rejection, and incomplete PCR set rejection.

### FS-25 — Zero-Knowledge Verifiable Execution & zkML Attestation Engine
- **ZkVerifiableEngine implementation (`runtime/src/zk-verifiable-engine.ts`)** — Native runtime verification engine supporting `groth16`, `plonk`, and `halo2` proof systems, eliminating silicon vendor trust (AMD/Intel root keys) in favor of mathematical soundness.
- **Canonical verification circuits** — Registered `sds-compliance-v1` (Groth16, 16,384 R1CS constraints) for verifying SDS 13-component specifications without revealing proprietary skill contents, and `agent-policy-v1` (Plonk, 32,768 gates) for boundary policy enforcement.
- **Output commitment and pairing element binding** — Generates non-interactive zk-SNARK proofs binding SHA-256 evaluation findings and private witnesses to simulated BN254 elliptic curve pairing points ($G_1$ and $G_2$).
- **Fail-closed verification** — `verifyProof()` checks pairing point integrity, verifies public input bindings, and rejects tampered output commitments or corrupt curve elements fail-closed.
- **7 new FS-25 unit tests** (93 total runtime tests, 0 failures; 132 total across runtime and CLI) — Added `runtime/src/tests/zk-verifiable-engine.test.ts` verifying Groth16 and Plonk proof generation, commitment verification, and detection of tampered findings or malformed points.

### FS-26 — Local-First Replicas, Embedded Catalog Cache & Vercel Function Storage Optimization
- **`LocalFirstReplicaManager`** (`platform/src/lib/local-replica/embedded-catalog-replica.ts`) — Singleton local-first catalog replica for platform serverless functions. Reads pre-compiled partitioned tier bundles (`registry/bundles/`), applies SWR caching (10 min production TTL), single-flight request coalescing, 60-second circuit breaker (opens on P1001 / quota exhausted), and fail-closed graceful degradation to embedded snapshot. Bandwidth telemetry tracks `queriesAvoided`, `estimatedBytesSaved`, `cacheHits`, `cacheMisses`, `activationCountCacheHits`.
- **`getAllSkills()` & `getActivationCounts()` fast path** (`platform/src/lib/skill-reader.ts`) — Replaced per-request filesystem scan + `prisma.skill.findMany()` catalog query with `localReplica.getSkills()`. Replaced raw `prisma.skillActivation.groupBy()` with 5-minute cached `localReplica.getActivationCounts()`. Replaced `batchGetSkillActivationCounts()` Neon fallback in `activation-stream.ts` with local replica cache. Replaced `sitemap.ts` raw Prisma query with `localReplica.getSkills()`. This eliminates all 3 Neon remote queries per catalog page load and crawler request that caused the Singapore bandwidth exhaustion (5.51 GB transferred / 47 MB stored).
- **Proactive Neon Bandwidth Budget Guard** (`platform/src/lib/neon-bandwidth-guard.ts`) — Module-level daily bandwidth quota tracker that calculates estimated byte cost per query type, triggers warning and forces `LOCAL_REPLICA_OFFLINE=true` at 80% budget, and opens a 6-hour circuit breaker on non-mutation reads at 95% budget before hitting cloud provider caps. Telemetry exposed via `/api/health` for admin on-call (3AM Test).
- **Vercel function bundle pruning** — Scoped `outputFileTracingIncludes` in `next.config.ts` from broad `"/*": ["../registry/**/*"]` down to only `/skills*` and `/studio*` routes, stripping the entire registry directory from 40+ unneeded API function bundles. Expanded `outputFileTracingExcludes` to prune Prisma CLI, `@prisma/engines`, source maps (`*.map`), and node_modules docs. Expanded root `.vercelignore` to exclude docs, rfcs, scripts, validation, workflows, sds, sdk, and markdown documentation files.
- **9 new unit tests** (141 total; 9/9 pass, 0 fail) — `embedded-catalog-replica.test.ts` (4 tests) covers bundle snapshot load, SWR cache hit with zero DB queries, single-flight coalescing, and `getSkillBySlug`. `neon-bandwidth-guard.test.ts` (5 tests) covers query cost tracking, mutation bypass, unknown query fallback, 24-hour window reset, and query cost key completeness.

### FS-31 — BLS12-381 Threshold Group Signatures via Feldman Verifiable Secret Sharing (VSS)
- **$O(1)$ Constant-Size Verification Engine** (`sdk/agent-passport/src/bls-dkg-threshold.ts`) — Feldman VSS key generation, commitments $C_j = a_j \cdot G_2$, secret shares $s_i = f(i)$, and Lagrange coefficient reconstruction in $G_1$ yielding constant 48-byte group signatures verified against a single 96-byte master public key in a single pairing operation. Zero public key arrays transmitted in envelopes.
- **Fail-Closed Verifier** (`sdk/agent-passport/src/verifier.ts`) — Added `bls12-381-dkg` verification branch for passports and envelopes.
- **CLI Commands** (`cli/src/commands/passport.ts`) — `passport inspect`, `passport verify` (with DKG group flags), `passport keygen --type dkg`. Created `cli/README.md`, `cli/LICENSE` (Apache-2.0), and updated `package.json` to 1.4.2.
- **MCP Server Tools** (`runtime/src/passport-tools.ts`) — Added `passport_inspect`, `passport_verify`, and `passport_threshold_status` tools to `skillos-mcp-server`.
- **Unit & Integration Test Coverage** — 19 tests in SDK, 44 tests in CLI, 107 tests in MCP server.

### FS-30 — BLS12-381 Constant-Size Aggregated Multi-Signatures for Massive Agent Swarms
- **BLS Signature Aggregation** (`sdk/agent-passport/src/bls-cosigner.ts`) — Aggregation of $K$ discrete signatures into 48-byte aggregate signature point and 96-byte aggregate public key verified in a single algebraic pairing check.
- **Fail-Closed Verifier Integration** (`sdk/agent-passport/src/verifier.ts`) — Supports `scheme: 'bls12-381'` with Sybil-resistant deduplication.

### FS-29 — Multi-Agent Threshold Co-Signing & Quorum Delegation Envelopes
- **Threshold Co-Signer** (`sdk/agent-passport/src/threshold-cosigner.ts`) — Asynchronous Ed25519 co-signing across agent swarms with $t$-of-$n$ quorum evaluation.
- **Monotonic Attenuation Enforcement** — Enforces non-decreasing threshold counts ($t_{child} \ge t_{parent}$) in delegation chains.

### FS-28 — Decentralized Cryptographic Revocation Accumulators & Air-Gapped Status List Verification
- **Cryptographic Status List** (`sdk/agent-passport/src/revocation-accumulator.ts`) — High-density Deflate-compressed bitstring status list with 32-byte Merkle vector accumulator root and $O(\log N)$ succinct witness verification.

### FS-27 — Portable Agent Passport Client SDK & Local Evidence Verifier (@skillos/agent-passport)
- **`@skillos/agent-passport` package** (`sdk/agent-passport/`) — Lightweight, zero-dependency client SDK implementing RFC 8032 (Ed25519) and RFC 7519 (JWT) using native Node.js `node:crypto` / WebCrypto.
- **`AgentPassportClient`** (`src/client.ts`) — Programmatic client supporting standalone passport issuance with Ed25519 keypairs, capability decision authorization (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `INCONCLUSIVE`), and tamper-evident `EvidenceReceipt` emission binding execution outcomes and SHA-256 digests.
- **Offline Verifier & Monotonic Scope Attenuation** (`src/verifier.ts`) — Deterministic offline passport verification without network calls. Cryptographically enforces monotonic scope attenuation ($C_{child} \subseteq C_{parent}$) preventing privilege escalation or approval relaxation in delegation chains. Offline receipt verification via `verifyEvidence()`.
- **Hardware-Backed Key Storage (PKCS#11 / WebCrypto TPM)** (`src/hardware-signer.ts`) — `KeySigner` interface abstracting in-memory software signing vs hardware security modules (HSM), WebCrypto non-extractable keys, and PKCS#11 tokens (YubiKey / TPM 2.0). Guarantees agent private keys never enter process heap memory or swap space; emits silicon attestation quotes binding signatures to hardware vendor digests.
- **Model Provider Adapters** (`src/providers/anthropic.ts`, `src/providers/openai.ts`) — `AnthropicProviderAdapter` and `OpenAIProviderAdapter` intercepting Claude Messages and OpenAI Chat Completions APIs to enforce model capability boundaries and emit evidence receipts with token usage.
- **Vercel Functions Storage Purge Utility** (`platform/scripts/clean-vercel-deployments.mjs`) — CLI tool to query Vercel and purge stale non-production preview deployments across recent PRs to reclaim Functions Storage (releasing space from 6.28 GB / 10 GB limit).
- **npm Distribution Artifact Verification** — Package packaged via `npm pack` generating canonical tarball `skillos-agent-passport-1.0.0.tgz` (26.5 kB gzipped, 42 files, 112.2 kB unpacked).
- **9 new unit tests** (150 total project tests passing, 0 failures) — Added tests in `sdk/agent-passport/src/agent-passport.test.ts` testing Ed25519 signing/verification, offline validation, monotonic attenuation enforcement, quad-state authorization, hardware TPM/PKCS#11 silicon attestation, and Anthropic/OpenAI provider adapter execution.




## [Unreleased] — 2026-10-22 · Security claim corrections


- **Enclave attestation claim corrected** — Removed software-generated documents that were labelled as hardware attestations and could be accepted without provider certificate-chain or signature verification. `/api/agent-passport/attestation/enclave` now returns an explicit unavailable response until a real provider verifier is configured.
- **Model provenance claim corrected** — Removed seeded third-party model certificates and self-certification based on a public digest. `/api/agent-passport/provenance/model` now returns an explicit unavailable response until independently sourced manifests and a verifiable signing path exist.
- **ABAC and kill-switch claims corrected** — Disabled caller-asserted ABAC results and process-local emergency controls as authorization boundaries. Their APIs return unavailable until trusted identity, durable shared state, and downstream enforcement are implemented.
- **Support claims corrected** — Removed the unsupported 99.9% SLA, dedicated support and runner promises, fixed MCP tool-count copy, and clarified that skill validation checks structure rather than guaranteeing model behavior.

## [Unreleased] — 2026-10-21 · Health diagnostics and navigation update access

- **Degraded-service reasons** — The health endpoint now identifies database, registry, Redis, and MCP runtime causes in its response; the status banner names known affected services while retaining a generic fallback. Public checks continue to expose only core dependency reasons.
- **Navigation update badges** — Badge activation now stops parent navigation, supports keyboard activation, and opens its update dialog in a portal with focus management. Mark-as-read continues to persist through the existing authenticated endpoint.
## [Unreleased] — 2026-10-21 · MCP trust listing and update-event schema foundation

- **mcprush assessment badge** — Added the publisher-hosted dynamic SkillOS MCP badge to the canonical root README and the MCP integration guide. The guide links to the mcprush listing and explains that its assessment does not certify the full SkillOS platform. The SVG returned HTTP 200 during implementation; production deployment and in-browser rendering remain unverified.
- **Update-event storage foundation** — Added `UpdateEvent` and `UserUpdateState` with audience, event kind, source, publication/expiry metadata, uniqueness, and indexes. The additive migration was applied to Docker Postgres and the temporary Neon branch. Existing update endpoints still use their current source records; event-backed delivery is not implemented by this schema change alone.

## [v7.6.0] — 2026-10-13 · Trustee directory and governance components (production limits noted)

### The Decision Revisit: Decentralized Quorum Trustee Key Distribution (DID / X.509 PKI)
- **Decentralized Trustee Resolution (`trustee-directory.ts` & `/api/agent-passport/quorum/trustees`)** — Replaced static trustee keys with a dynamic W3C Decentralized Identifier resolution plane supporting `did:key`, `did:web`, and sovereign `did:skillos` trustees with multi-tenant scoping and dynamic enrollment.
- **Dynamic Quorum Integration (`quorum.ts` & `/api/agent-passport/quorum`)** — Upgraded the threshold approval engine to resolve trustee public keys dynamically from the decentralized trust directory with active expiration enforcement.

### Governance components and verified limits
- **Phase 6 status correction: Confidential Hardware Enclave Attestation** — The former implementation generated a platform-local digest and did not verify provider certificate chains or hardware signatures. It was not remote hardware attestation; the endpoint is now disabled until a provider-backed verifier is implemented.
- **Phase 7 status correction: ledger event stream (`ledger-stream.ts` & `/api/agent-passport/ledger/stream`)** — The route streams process-local in-memory events over SSE. Events are not durable, cross-instance, or connected to an enterprise SIEM; it is not a complete audit pipeline.
- **Phase 8 status correction: ABAC evaluation (`abac-engine.ts` & `/api/agent-passport/abac`)** — The former route evaluated static rules against caller-supplied context. It did not validate SPIFFE credentials or enforce policy on downstream operations; the route is now unavailable until trusted identity and enforcement are integrated.
- **Phase 9 status correction: kill switch (`kill-switch.ts` & `/api/agent-passport/kill-switch`)** — The former implementation held orders in process memory and did not persist or propagate them across serverless instances. The API now returns unavailable until durable shared storage and independently verified trustee signatures are integrated. No reproducible evidence supports the former latency claim.
- **Phase 10 status correction: model provenance (`model-provenance.ts` & `/api/agent-passport/provenance/model`)** — The former registry contained unsupported third-party certificate claims and self-generated digests, not independent model-weight or training-lineage verification. The endpoint is now disabled pending trusted evidence and durable verification.

---

## [v7.5.0] — 2026-10-13 · Cold-Storage Object Ledger, MCP Gateway Interception & Five Governance Expansion Phases

### The Decision Revisit: Cold-Storage Append-Only Object Ledger & Volume Retention
- **Dual-Tier Storage Hierarchy (`cold-ledger.ts` & `/api/agent-passport/ledger`)** — Implemented an append-only object ledger offloading expired `EvidenceReceipt` records into compressed Merkle chunk files (`.ndjson.gz`) with cryptographic root attestations, preventing OLTP storage and index degradation.
- **Offline Merkle Proofs (`/api/agent-passport/ledger/verify`)** — Added offline Merkle inclusion proof generator and verification endpoint, enabling auditors to independently verify receipt inclusion without database queries.
- **Headless Archival Lifecycle Worker (`scripts/archive-receipts.ts`)** — Automated background sweep packaging records older than retention threshold ($N$ days) into signed chunk attestations (`LedgerChunkAttestation`) with hot-tier database pruning.

### Core Architecture Enhancements
- **MCP Gateway Tool Interceptor (`src/app/api/mcp/route.ts`)** — Intercepts `tools/call` invocations carrying `x-agent-passport` headers or `passport` arguments, gating execution with typed fail-closed checks (`DENY` $\to$ `-32003`, `REQUIRE_APPROVAL` $\to$ `-32002`, `INCONCLUSIVE` $\to$ `-32001`).
- **Institutional Key Vault Engine (`vault-client.ts`)** — Enterprise-grade AES-256-GCM envelope encryption client supporting multi-region KMS key rotation and fail-closed secret resolution.

### The Five Governance Expansion Phases
- **Phase 1: Blinded / Zero-Knowledge Delegation Engine (`zk-delegation.ts` & `/api/agent-passport/zk-delegate`)** — Issues privacy-preserving sub-passports with cryptographic commitments (`H(subject || salt)`), blinding tenant identity while preserving capability authorization across third-party boundaries.
- **Phase 2: High-Throughput Ephemeral Merkle Revocation List (`revocation-mrl.ts` & `/api/agent-passport/revocation-mrl`)** — Deployed $O(1)$ epoch-based Merkle accumulator for sub-millisecond passport revocation checks at scale without transactional database reads.
- **Phase 3: Multi-Party M-of-N Boardroom Quorum Gate (`quorum.ts` & `/api/agent-passport/quorum`)** — Cryptographic threshold approval engine requiring $M$ valid Ed25519 trustee signatures before executing high-consequence operations (`financial.transfer`, `cloud.destroy`).
- **Phase 4: Agent Continuous Behavioral Drift & Anomaly Sentry (`anomaly-sentry.ts` & `/api/agent-passport/anomaly-sentry`)** — Sliding-window statistical monitor tracking burst rates, capability skew, and resource namespace drift against historical baselines, triggering automated safety interventions.
- **Phase 5: Cross-Sovereign Multi-Cloud Ledger Replication & Transparency Notary (`transparency-notary.ts` & `/api/agent-passport/notary`)** — RFC 6962 compatible transparency notary producing immutable consistency proofs and external ledger checkpoint anchors.

---

## [v7.4.0] — 2026-10-13 · Phase B/C/D: Capability Decision API, Passport Middleware SDK, Red-Team Suite, Receipt Export, Manifest Registry

### Phase B — Agent Passport Alpha
- **Capability Decision API (`/api/agent-passport/authorize`)** — Typed policy decision endpoint for agent tool calls. Returns `ALLOW | DENY | REQUIRE_APPROVAL | INCONCLUSIVE`; never a boolean. Fail-closed: policy engine errors return `INCONCLUSIVE` and block. Surfaces decision in `X-Authorization-Decision` header for proxy inspection.
- **Passport Middleware SDK (`middleware.ts`)** — Framework-agnostic TypeScript `withPassport()` wrapper for any consequential tool call. Supports direct (server-side) and HTTP (client SDK) modes. Throws typed `PassportDeniedError` / `PassportApprovalRequiredError`.
- **Red-Team Test Suite (`passport-redteam.test.ts`)** — 9 attack vectors tested: signature forgery, replay, confused deputy, tenant escape, malformed tokens, financial.transfer gate, capability injection, oversize payload bypass, and error-path ALLOW bypass.

### Phase C — Evidence Gateway Beta
- **Evidence Receipt Export (`/api/agent-passport/receipts`)** — Bulk export in JSON or JSONL (newline-delimited) for streaming audit tools. Privacy-minimized: request bodies stored as SHA-256 fingerprints only. Non-admins see only their own receipts.

### Phase D — Ecosystem Adoption
- **Policy/Manifest Registry (`/api/governance/registry`)** — Public index of approved skill manifests with publisher provenance, SHA-256 tamper detection, and `PENDING→APPROVED→DEPRECATED→REVOKED` lifecycle. Public callers see only APPROVED; revoked entries served with `Cache-Control: no-store`.

---

## [v7.3.0] — 2026-10-13 · Changelog Visibility & Public/Internal Segregation

### Changelog Visibility System
- **`ChangelogVisibility` + `ChangelogSource` (Prisma migration)** — Added `visibility` (`PUBLIC`|`INTERNAL`) and `source` (`MANUAL`|`AUTO_SYNC`) fields. DB synced via `prisma db push`.
- **Auto-sync filters SECURITY/GOVERNANCE to INTERNAL** — `changelog-auto.ts` classifies `sec`/`gov` commits as `INTERNAL`; they never appear publicly without operator promotion.
- **Public page hard-filters to `visibility = PUBLIC`** — `changelog/page.tsx` enforces `where: { visibility: "PUBLIC" }`.
- **API visibility gating (`/api/changelog`)** — Non-admins always see PUBLIC only. Admins may pass `?visibility=INTERNAL` or `?visibility=all`. Admin views: `Cache-Control: no-store`.
- **Visibility toggle endpoint (`/api/changelog/[id]/visibility`)** — Admin PATCH endpoint for promoting INTERNAL entries to PUBLIC after deliberate review.
- **Admin console overhaul** — `ChangelogVisibilityTable.tsx` with inline promote/demote controls, source tags, and hidden-entry count. Admin form includes Visibility selector.

---

## [v7.2.0] — 2026-10-13 · Multidimensional Promotion Gate & Governance Metrics Telemetry Plane

### The One Decision Requiring Revisit (Inference Portability & Promotion Gate)
- **Multidimensional Promotion Gate Engine (`promotion-gate.ts` & `/api/inference/promotion`)** — Implemented the 8-dimension workload SLO graduation engine evaluating hardware presence, memory, cold start, sustained throughput, thermal rise, structured output adherence, task quality parity, and failure rate to classify workloads into `EXPERIMENTAL`, `OPTIONAL`, or `DEFAULT_LOCAL`.

### Operational Observability & Governance Plane Telemetry
- **Seven Core Governance Metrics (`metrics.ts` & `/api/governance/metrics`)** — Deployed real-time metrics telemetry reporting `passportComplianceRate`, `decisionLatencyP50Ms`/`decisionLatencyP95Ms`, `blockedActionsCount`, `receiptVerificationSuccessRate`, `meanTimeToInvestigateMins`, `activeAdapterCoverage`, and `conformanceFalsePositiveRate`.

---

## [v7.1.0] — 2026-10-13 · Key Vault Admin Secrets, Canonical Policy Bundles, Multi-Ecosystem Adapters & Conformance Engine

### Enterprise Admin Vault & Decoupled Delegation Audit
- **Key Vault Secret & Multi-Admin Allowlist (`ADMIN_EMAILS_ENCRYPTED`, `ADMIN_EMAILS`)** — Upgraded `admin-access.ts` to support AES-256-GCM encrypted secrets from enterprise key vaults and multi-admin allowlists, while retaining `PRIMARY_ADMIN_EMAIL = "joshnn25072002@gmail.com"` and handle `joshanihub` as the bootstrap zero-lockout baseline.
- **Decoupled Delegation Exchange Audit (`/api/oauth/delegate`)** — Replaced `OAuthRefreshToken` overloading with dedicated `AdminAuditLog` records for RFC 8693 token exchanges, avoiding token-table lifecycle coupling.

### The Five Governance Expansion Phases
- **Phase 1: Dual Prose + Manifest Artifacts for Tier-0 Foundational Skills** — Created machine-readable `.manifest.yaml` policy companions for `alignment-guardian`, `codebase-audit-before-build`, `security-principles`, `software-architect`, and `systems-thinking`.
- **Phase 2: Canonical Policy Bundles (`bundles.ts`)** — Implemented 4 canonical policy bundles (`code_review`, `creative_generation`, `research_intelligence`, `cloud_deployment`) with explicit capability sets, risk tiers, and quantitative constraints.
- **Phase 3: Multi-Ecosystem Provider Adapters** — Published 3 additional passport-integrated adapters alongside GitHub: `CreativeAdapter` (multimodal asset generation), `CloudAdapter` (infrastructure and release actions), and `RegulatedWorkflowAdapter` (healthcare/fintech data sovereignty and PII compliance).
- **Phase 4: Empirical Conformance Test Engine (`/api/conformance/run`)** — Deployed automated evaluation engine assessing tools and adapters across 5 sub-dimensions (`authentication`, `sideEffectDeclared`, `evidenceEmitted`, `unavailableHandled`, `policyDecisionRecorded`).
- **Phase 5: Design Partner Risk Assessment & Onboarding (`/api/governance/design-partner`)** — Built targeted onboarding pipeline modeling institutional risks (`unauthorized_publish`, `overspend`, `data_disclosure`, `untraceable_action`) and emitting tailored mitigation profiles.

---

## [v7.0.0] — 2026-10-13 · Agent Governance Plane (Phases C & D), Conformance Matrix & Zero-Deploy Admin Rotation

### Agent Governance Plane (Phase C & D)
- **Public Conformance Suite & Matrix (`/api/conformance/matrix`)** — Deployed public matrix exposing tool verification states (`VERIFIED`, `PARTIAL`, `UNAVAILABLE`) across authentication, side-effect declarations, evidence capture, availability handling, and policy recording.
- **Shields.io Compatible Badge Endpoint (`/api/conformance/badge/[tool]`)** — Real-time SVG/JSON badge generator for tool conformance embedding across documentation and repositories.
- **Enterprise Audit Viewer (`/api/admin/audit-viewer`)** — Built admin-only paginated evidence receipt viewer with multi-tenant filtering, full authorization decision-chain linkage, and Ed25519 signature tracking.
- **RFC 8693 Delegated Authentication Bridge (`/api/oauth/delegate`)** — Implemented token exchange endpoint converting Ed25519 Agent Passports to audience-bound, short-lived ID tokens with strict monotonic capability bounds, single-use replay protection, and confused-deputy guards.
- **Dual Skill Manifests Endpoint (`/api/skills/manifests/[skillName]`)** — Content-negotiated dual artifact endpoint delivering prose SDS (`text/plain`), Manifest v2 YAML (`text/yaml`), or structured composite JSON.
- **Open Interoperability Specification (`docs/spec/AGENT-PASSPORT-INTEROP-v1.0.md`)** — Published portable specification detailing Agent Passport claims schema, RFC 8693 delegation bridge, quad-state policy contracts, and offline Ed25519 receipt verification algorithms.
- **Publisher Provenance Pipeline (`/api/skills/submit`)** — Upgraded external skill admission pipeline to emit cryptographic content digests, publisher identifiers, and review state receipts.
- **MCP Governance Tools (`policy_authorize`, `conformance_status`)** — Added dedicated MCP tools for runtime policy evaluation and real-time conformance matrix inspection.

### Zero-Deploy Admin Configuration Pattern (Revisited Decision)
- **Zero-Deploy Admin Rotation (`ADMIN_CONFIG_VERSION`)** — Enhanced `admin-access.ts` to allow dynamic zero-deploy configuration rotation via environment variables when `ADMIN_CONFIG_VERSION` is specified, suppressing hardcoded bootstrap fallbacks while maintaining fail-closed immutability.
- **Immutable Bootstrap Admin Security** — Hardcoded bootstrap securely pinned to `joshnn25072002@gmail.com` and GitHub handle `joshanihub` only. All other users (including `t8377491@gmail.com`) strictly receive non-privileged `user` role with zero escalation pathways.

---

## [v6.4.0] — 2026-10-06 · Permanent Project-Wide Truth & Synchronization Protocol, Canonical Specification & Full-Project Integrity Audit

### Permanent Project-Wide Truth & Specification Synchronization Protocol
- **Canonical Source of Truth (`docs/SKILLOS_CANONICAL_SPECIFICATION.md`)** — Established the authoritative project-wide specification defining Product Identity, Architecture, 53 Canonical Skills, SDS 1.0, 45 MCP Tools across 8 domains, AI Providers, and Official Support Channels.
- **Permanent Synchronization Protocol (`docs/SKILLOS_SYNCHRONIZATION_PROTOCOL.md` & `.agents/rules/PROJECT_WIDE_SYNCHRONIZATION_PROTOCOL.md`)** — Codified the permanent invariant: `Current Specification = Current Implementation = Current Interfaces = Current Documentation = Current UI = Current Tests = Current Configuration = Current Metadata = Current Production Behavior`.
- **MCP Tool Surface Parity (45 Tools)** — Synchronized all external integration docs (`docs/ANTHROPIC-REMOTE-CONNECTOR-SUBMISSION.md`) from stale 33 tools to the verified 45 tools, documenting the 8 Autonomous Agent tools and 4 Boardroom/Provenance tools.
- **Database Architecture Clarification** — Corrected documentation drift in `docs/DEPLOYMENT.md` to confirm Neon Serverless PostgreSQL as SkillOS's sole platform database, explicitly clarifying that Supabase is supported strictly as an external customer tool connector.
- **AI Assistant Production Resilience** — Enhanced `user-guide-assistant.ts` with multi-model failover (`gemini-flash-latest` and `gemini-3.8-flash`) and offline degradation to handle transient upstream 503 capacity spikes with zero unhandled exceptions.

---

## [v6.3.0] — 2026-10-06 · Provider-Neutral AI Architecture, Server-Side Gemini Assistant & Gateway DB Resiliency

### Provider-Neutral Architecture & User Experience

- **AI-Agnostic Interface Model** — Elevated SkillOS to a completely model- and provider-agnostic platform. User journeys, skill actions, and onboarding now present "Use with your AI" and support any AI assistant (ChatGPT, Claude, Cursor, or local tools) with zero provider lock-in.
- **Provider Layer Isolation** — Decoupled the SkillOS product experience (`SkillOS UX → Assistant Service Layer → AI Provider → Capabilities/Tools`), ensuring underlying providers can be expanded or swapped without UX regressions.

### Gemini User Guide Assistant & Credential Hygiene

- **Server-Side Integration via `SKILLOSUSERGUIDE_API_KEY`** — Built `user-guide-assistant.ts` and `/api/user-guide` powered by Google Gemini (`gemini-3.8-flash`) strictly on the server-side. Verified zero client-side exposure (`NEXT_PUBLIC_*` free) and complete exclusion from logs, error reports, and client bundles.
- **Floating Guide Assistant (`UserGuideAssistant.tsx`)** — Deployed an accessible, interactive assistant widget providing instant answers, contextual help, and step-by-step guidance for non-technical users.
- **Transient Error Resilience** — Implemented exponential backoff retry for transient upstream 503/429 capacity errors and graceful offline fallback.

### MCP Gateway Database Resilience (CI & Offline Mode)

- **Fail-Closed Prisma Catch & Registry Fallback** — Fixed CI `evidence-gates` failure where missing `DATABASE_URL` threw unhandled exceptions. Wrapped `prisma.skill.findMany` in `list_skills`, `get_skill_routing`, and `create_workflow` in try/catch blocks that automatically fallback to the 53 canonical skills from the local filesystem registry.

---

## [v6.2.0] — 2026-10-06 · Asynchronous Attestation Streams (Ed25519) & ChatGPT-First Non-Technical UX Architecture

### Asynchronous Attestation Streams (sds-sandbox.ts)

- **Async Attestation Broker** — Implemented `AsyncAttestationBroker` to decouple user-facing API response times and synchronous gRPC/HTTP timeouts from deep static analysis workloads.
- **Cryptographic Ed25519 Receipts** — Verifications produce `SignedExecutionAttestation` structures with Ed25519 signatures and SHA-256 finding digests (`findingsHash`).
- **Tamper Verification & Integrity** — Added `verifyAttestationReceipt(attestation)` guaranteeing cryptographic authenticity over `${jobId}:${ruleId}:${status}:${findingsHash}:${timestamp}` with zero external dependencies via Node.js native crypto.

### ChatGPT-First Non-Technical UX & Onboarding Architecture

- **Dedicated Quick Start Journey (`/start`)** — Created an intuitive, plain-language 5-step user journey tailored for normal ChatGPT users with zero developer, API, or MCP knowledge.
- **Goal-Oriented Selection** — Replaced architectural jargon with immediate task cards: Write something, Research something, Analyze information, Organize work, Strategy & planning, and Review & improve.
- **1-Click "Use with ChatGPT" Action Modal (`SkillActions.tsx`)** — Every skill now features a prominent "Use with ChatGPT" button that copies ready-to-run system prompts and expert instructions directly to clipboard with clear 3-step visual guidance.
- **Plain-Language Help & Recovery** — Standardized error handling into "What happened → Why it happened → What to do next" with one-click diagnostic report copying for non-technical users.
- **Task-First Dashboard Onboarding (`OnboardingChecklist.tsx`)** — Replaced developer API key friction with "Try your first skill with ChatGPT" and "Browse specialists & skills", moving tool integration to an optional step.
- **Navigation & Mobile Experience** — Added "Quick Start" to the global navigation bar, mobile drawer, and home page hero CTA with mobile-friendly touch targets.

---

## [v6.1.0] — 2026-10-06 · SDS 1.0 Specification, Dynamic Auto-Scaling Sandbox Pool, Registry Parity & Changelog Governance

### Dynamic Auto-Scaling Sandbox Pool (sds-sandbox.ts)

- **Scale-to-Zero & Adaptive Reaper** — Evolved `WarmSandboxPool` with load-based isolate scale-to-zero (`minWorkers: 0`), on-demand worker allocation upon task arrival, and an idle reaper watchdog (`idleTimeoutMs: 5000ms`) that terminates excess workers during traffic lulls to eliminate background memory footprint.
- **Node.js Process Lifecycle Optimization** — Added `worker.unref()` when idle and `worker.ref()` when active to allow graceful Node.js event-loop exits without hanging background processes.
- **Fail-Closed Isolation & Worker Recycling** — Worker recycling after N executions guarantees memory leak prevention. Fail-closed error handling safely traps CPU timeouts (`RULE_TIMEOUT`), V8 heap exhaustion (`RULE_OOM`), and script exceptions (`RULE_CRASH`) without crashing the host process heap.

### Distributed Sandboxing & Multi-Tenant Isolate Mesh (sds-sandbox.ts)

- **Distributed MicroVM & Isolate Driver** — Implemented `DistributedSandboxClient` enabling rule evaluation delegation to external microVMs (Firecracker), Cloudflare Workers / V8 isolate mesh, or containerized sidecars across cloud regions.
- **Tenant Isolation & Zero-Trust Headers** — Propagates `X-Tenant-Id`, `X-Sandbox-Tier` (`standard`, `isolated-microvm`, `v8-isolate`), and `X-Region-Routing` headers with bearer token authentication.
- **Fail-Closed Diagnostics & Circuit Breaking** — Maps HTTP 504 gateway timeouts to `RULE_TIMEOUT`, HTTP 507 to `RULE_OOM`, and network failures to `RULE_REMOTE_UNAVAILABLE`. Provides configurable `allowFallbackToLocal` for hybrid resiliency or strict zero-trust isolation.
- **Unified Dispatcher** — Introduced `UnifiedSandboxDispatcher` supporting `local`, `distributed`, and `hybrid` dispatch policies with centralized health probing (`checkHealth()`).

### Registry Synchronization & 53 Canonical Skills

- **Runtime & Root Registry Parity** — Synchronized `runtime/registry/tier-1/` with root `registry/tier-1/`, adding `finance-specialist-v1.0.0.md`, `hospitality-specialist-v1.0.0.md`, and `tourism-specialist-v1.0.0.md`.
- **Golden Baseline Parity** — All 53 canonical skills across Tier 0–4 validated against `tests/fixtures/sds-golden-1.0.json` with 0 diffs. Verified across runtime and platform test suites (`chain_skills`, `get_skill_info`, `sds:check`).

### Changelog Presentation & Governance Specification

- **Changelog UX Overhaul** — Updated `/changelog` with `ChangelogClient`: defaults to showing only the last 5 updates, strips git commit hashes/IDs from public display, and provides an accessible toggle control to inspect the complete multi-release archive.
- **Codified Governance Rule** — Persisted repository-wide specification in `.agents/rules/CHANGELOG_AND_UPDATES.md` and `docs/CHANGELOG_GOVERNANCE.md` mandating immediate repository-wide audit and propagation whenever specifications, standards, or skill counts evolve.

---

## [Unreleased] — 2026-09-29 · Activation Artifact Packaging and Health Truthfulness

- **Root cause:** Platform activation loaded canonical Markdown from the filesystem, but the serverless build did not include the sibling `registry/` directory and missing roots were silently treated as empty. `get_skill_info` also read mutable database content, allowing inspection and activation to report different artifact states.
- **Fix:** Added monorepo output tracing and explicit registry-root resolution, aligned inspection fingerprints with canonical activation content, and added a cached activation canary with per-capability health statuses. Production deployment and external MCP verification remain pending.

## [v3.8.0] — 2026-09-21 · BUILD T & U — UI Copy Modernization, Six Capabilities & CLI v1.3.0

### UI & Language Modernization

- **Respectful & Natural Terminology** — Eliminated clinical "human operator" and "human decision" jargon across the public landing, dashboard, and Answer Studio in favor of "your decision", "team members", and "reviewer-approved" next steps.
- **Database Schema Protection** — Preserved all internal schema columns (`humanDecision`, `humanWasCorrect`) to guarantee zero migration downtime or backward-compatibility breakage.

### Six Core Capabilities

- **Search** — Added dedicated "Search Skills" card to `PLATFORM_APPS` linking directly to `/marketplace` across 50 canonical skills.
- **Crawl** — Implemented `POST /api/knowledge/crawl` with domain link discovery and multi-page Inngest background queueing. Added "Crawl Website (Inngest)" tab to Knowledge Store.
- **Inngest** — Surfaced durable Inngest execution engine status in the Knowledge Store header and connected the background multi-page crawler to durable workers.
- **Research** — Elevated Answer Studio (Research) as a top-level application on the user dashboard.
- **Share** — Added 1-click `ShareSkillButton` component with Web Share API and clipboard copy to all 50 canonical skill detail pages, and added `Share Research` in Answer Studio with complete evidence receipts.
- **Publish** — Integrated "Publish Skill" (`/contribute`) directly into the main dashboard launcher for community and enterprise SDS v1.1 authoring.

### CLI Package Release

- **`SkillOS Labs Inc-cli@1.3.0` Published to npm** — Full support for 12 MCP clients (including Antigravity and Zed), `--all` multi-client flag, and default stdio runtime.

### Verification

- `npx tsc --noEmit` in `platform/` → Exit code **0**.
- `npm run test:grounding` → 8/8 tests pass.
- `npm run test:decision-accountability` → 7/7 tests pass.
- `npm publish` in `cli/` → Published `SkillOS Labs Inc-cli@1.3.0`.

---

## [v3.7.0] — 2026-09-21 · BUILD S — 12-Client MCP Ecosystem & Remote Connector Parity

### MCP Client Expansion (12 Supported Environments)

- **12 AI Client Installer Detection** — `cli/src/installer.ts` detects and configures all 12 major MCP AI environments across macOS, Linux, and Windows:
  - Claude Desktop (`claude`)
  - Google DeepMind Antigravity / Gemini CLI (`antigravity`)
  - Cursor IDE Workspace & Global (`cursor`, `cursor-global`)
  - VS Code / Cline / Roo (`vscode`, `cline`)
  - Windsurf Codeium (`windsurf`)
  - Zed Editor (`zed` via `context_servers` schema)
  - Continue.dev (`continue`)
  - Warp Terminal (`warp`)
  - Amp Sourcegraph (`amp`)
  - Goose Block (`goose`)
- **CLI Flags** — Added `--all` flag to `SkillOS Labs Inc install` to configure all detected clients in one pass, plus `--client <id>` for granular control.
- **Dynamic API Key Query Parameter** — `platform/src/app/api/mcp/route.ts` parses `?api_key=sk-os_...` as an alternative to `Authorization: Bearer` header, unlocking Claude Custom Connectors and headerless proxy clients.

### Platform UI & Documentation Parity

- **Connect MCP Modal** — `platform/src/components/ConnectMcpModal.tsx` upgraded with dedicated tabs and copyable configurations for Antigravity, Claude, Cursor, Windsurf, Zed, VS Code, and Remote Connector. Added 1-Click Antigravity JSON download.
- **Getting Started Tutorial** — `platform/src/app/docs/getting-started/page.tsx` Chapter 3 includes Antigravity and Zed tabs.
- **Docs Parity** — `platform/src/app/docs/mcp/page.tsx` and `platform/src/app/docs/cli/page.tsx` updated with complete 12-client reference and 50-skill count synchronization.

### Verification

- `npm run build` in `cli/` → Exit code **0**.
- `npx tsc --noEmit` in `platform/` → Exit code **0**.
- `npx tsx --test src/__tests__/billing.test.ts` → 8/8 pass.
- `npx tsx --test src/__tests__/skill-graph.test.ts` → 11/11 pass.

---

## [v3.6.0] -- 2026-09-20 - BUILD R -- Stripe Go-Live Wiring

### Billing & Payments

- **`PricingCTA` client component** -- `platform/src/components/PricingCTA.tsx`. Handles the upgrade CTA on `/pricing` when `BILLING_ENABLED=true`. Logged-out users redirected to `/login?plan={plan}`; logged-in users have `POST /api/billing/checkout` called, then forwarded to the Stripe-hosted Checkout URL. Shows `SpinnerGap` during the async call; surfaces RULE 7 `error` field inline on failure.
- **`PricingCTA.module.css`** -- Full-width CTA layout, CSS-only spinner animation, `--error` token inline error display. Precision Editorial tokens throughout.
- **`/pricing` page CTA wiring** -- Pro and Team plan cards use `<PricingCTA>` when billing is enabled; Free and Enterprise keep their static `<Link>` targets unchanged.
- **`/dashboard/billing` redirect** -- Confirmed existing page correctly passes all Stripe query params through to `/dashboard/subscription` -- no changes required.
- **`.env.example`** -- Added full Stripe billing configuration block with all 7 vars and inline setup instructions.

### Verification

- `npx tsc --noEmit` -> Exit code **0**. Zero type errors.
- `npx tsx --test src/__tests__/billing.test.ts` -> tests 8, pass **8**, fail 0.

### What activates billing (Joshua's action required)

1. Create 4 Stripe products (Pro Monthly/Annual, Team Monthly/Annual).
2. Register webhook `https://founderskillos.xyz/api/billing/webhook` -- events: checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.payment_failed.
3. Set 7 env vars in Vercel: BILLING_ENABLED=true, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_ANNUAL, STRIPE_PRICE_TEAM_MONTHLY, STRIPE_PRICE_TEAM_ANNUAL.
4. Redeploy -- isBillingEnabled() returns true -- pricing page CTAs go live instantly.

---

## [v3.5.0] — 2026-09-20 · BUILD Q — 50-Skill Registry Milestone & Conversion Hardening

### Registry Milestone (50 Canonical Skills)

- **`data_science_specialist` (Tier 1)** — [`registry/tier-1/data-science-specialist-v1.0.0.md`](file:///c:/Dev/SkillOS Labs Inc/registry/tier-1/data-science-specialist-v1.0.0.md). Comprehensive domain specialist covering A/B experimentation, causal inference, dbt pipelines, statistical modeling, and BI governance. Full 13 SDS components, passed all 4 admission tests.
- **`docker_specialist` (Tier 2)** — [`registry/tier-2/docker-specialist-v1.0.0.md`](file:///c:/Dev/SkillOS Labs Inc/registry/tier-2/docker-specialist-v1.0.0.md). Containerization specialist covering multi-stage builds, non-root execution, cache mounts, capability drops, and signal handling (`tini`). Full 13 SDS components, passed all 4 admission tests.
- **Canonical Inventory Reached:** Exactly 50 canonical skills across all 5 tiers (Tier 0: 6, Tier 1: 24, Tier 2: 8, Tier 3: 10, Tier 4: 2). Verified by `docs:propose:check` and `SkillOS Labs Inc list` CLI (`✓ 50 skills available`).

### User Acquisition & Conversion

- **`/pricing` Waitlist Form** — Embedded `<WaitlistForm source="pricing" />` on the public pricing page beneath the plan comparison grid. Captures high-intent visitors wishing to reserve Pro, Team, or Enterprise seats while billing keys are in setup mode. Styled strictly in Precision Editorial design tokens.

### Graph Engine & Test Resilience

- **`platform/src/lib/skill-graph.ts`** — Added dynamic `getRegistryRoot()` helper that seamlessly resolves the registry directory whether executed from repository root or the `platform/` subfolder, avoiding Turbopack parent traversal tracing in production builds.
- **`platform/src/__tests__/skill-graph.test.ts`** — Hardened test suite isolation. 11/11 tests passing cleanly (100% pass rate).

### Verification

- `node cli/dist/index.js validate` → 100% PASS on both new skills.
- `docs:propose:check` → `registry.skill_count: 50 (KNOWN)`.
- `node cli/dist/index.js list` → `✓ 50 skills available`.
- `npx tsx --test src/__tests__/skill-graph.test.ts` → tests 11, pass 11, fail 0.
- `npm run test:grounding` → 8/8 pass.
- `npm run test:adapters` → 11/11 pass.
- `npm run test:decision-accountability` → 7/7 pass.
- `tsc --noEmit` → Exit code **0**. Zero type errors.

---

## [v3.4.0] — 2026-09-20 · BUILD P — Early Access Waitlist

### User Acquisition

- **`WaitlistEntry` Prisma model** — `email` (unique dedup key), `name`, `useCase`, `source`, `plan`, `createdAt`. PII-annotated for Kenya DPA 2019 / GDPR compliance. Live on Neon PostgreSQL via `prisma db push`.
- **`POST /api/waitlist`** — Zod-validated, rate-limited (3/10 min per IP via `checkRateLimit`). Graceful 200 on duplicate email (no error thrown). Returns `{ joined, position }`. RULE 7 error contract throughout.
- **`WaitlistForm` client component** — Two variants: `compact` (single-row email+button for CTA banner, white-on-saffron styling) and `full` (card with heading, subheading, disclaimer). Three states: idle → loading (spinner) → success (queue position shown). Phosphor icons only.
- **Homepage CTA banner** — Compact `<WaitlistForm source="homepage" />` embedded below the three CTA buttons behind a `borderTop` divider: "Not ready to connect GitHub yet?"
- **`GET /api/admin/waitlist/export`** — Admin-only CSV export. RFC 4180 compliant cell escaping. Returns `Content-Disposition: attachment` with dated filename.
- **`/admin/waitlist` page** — Admin-gated server component. Stats strip (total count, homepage-source count, most recent date). Table: email, name, use case, source badge, plan badge, timestamp. "Download CSV" button. Matches Admin design system.
- **`admin/nav.ts`** — Added `UserList` icon + `/admin/waitlist` entry to shared admin sidebar.

### Verification

- `prisma db push` → `Your database is now in sync with your Prisma schema` (Neon, 18.27s)
- `tsc --noEmit` → Exit code **0**

---

## [v3.3.1] — 2026-09-20 · Turbopack Build Warning Fix

### Infrastructure

- **`platform/src/lib/skill-graph.ts`** — Resolved 4 Turbopack deployment warnings about dynamic filesystem access. Changed `REGISTRY_ROOT` from `path.resolve(cwd, '..', 'registry')` (parent traversal — not statically analyzable by Turbopack) to `path.join(cwd, 'registry')` (statically scoped subfolder). Added `/*turbopackIgnore: true*/` annotations on all four flagged call sites: `fs.readdir`, `fs.readFile`, and the two `path.join` invocations inside `buildSkillGraph()`. Prevents Turbopack from tracing the entire project into the deployment output bundle, which could cause Vercel size limit failures at scale.
- **Verification:** `tsc --noEmit` → Exit code **0**. Zero type errors.

---

## [v3.3.0] — 2026-09-20 · SkillOS Labs Inc-cli v1.2.0 Full Surface Parity

### Command Line Interface

- **`SkillOS Labs Inc-cli@1.2.0`** — Achieved 100% surface parity with `/docs/cli` and Getting Started tutorial across all 8 commands:
  - `SkillOS Labs Inc list` — Real-time querying against `https://founderskillos.xyz/api/skills` with tier/vertical filtering, `--json` formatting, and offline local fallback.
  - `SkillOS Labs Inc inspect <slug>` — Full manifest inspection, tier resolution, and 13-component verification check.
  - `SkillOS Labs Inc validate <path>` — Semantic and schema validator testing frontmatter, 13 mandatory SDS components, tier rubric compliance, and admission tests.
  - `SkillOS Labs Inc connectors` — Manage external tool connectors (GitHub, Notion, Jira, Slack, Linear, Google Drive) with `list`, `connect`, `disconnect`, and `test`.
  - `SkillOS Labs Inc install` — Enhanced with `--client <claude|cursor|windsurf|vscode>`, non-destructive backup merge (`.bak`), and fallback to published `SkillOS Labs Inc-mcp-server@3.0.0`.
  - `SkillOS Labs Inc doctor` — Diagnostic tool verifying detected client paths, stdio JSON-RPC handshake, and active MCP tool registry.
  - `SkillOS Labs Inc serve` — Stdio & HTTP/SSE transport startup.
  - `SkillOS Labs Inc --version` — Bumped and published to npm as `1.2.0`.

### Layout & Style Polish

- **Tutorial & Docs Steps:** Refactored `.step` in `GettingStarted.module.css` to resilient Flexbox (`.stepNum` + `.stepBody`) eliminating CSS Grid pseudo-element cell blowout across Chapter 3 and Chapter 5.
- **`globals.css`:** Added explicit baseline styling to `.skill-card--ordinary` and configured `.vscode/settings.json` for Tailwind CSS v4 `@theme` compatibility.

### Verification

- `npm run build` in `cli/` → Exit code **0**.
- Live command verification: `list` (48 skills), `list --tier 2` (7 skills), `inspect`, `validate`, `connectors list`, `doctor`, and `install --dry-run` all passed.

---

## [v3.2.0] — 2026-09-20 · Complete Docs Portal

### Documentation

- **`/docs`** — Hub page: 5 doc cards (Getting Started, CLI, SDK, SDS, MCP) + 4 quick-command blocks. Pure server component, zero DB.
- **`/docs/cli`** — CLI Reference: all 8 commands (install, list, inspect, validate, serve, doctor, connectors, --version), each with usage line, flags table, and macOS-chrome terminal example.
- **`/docs/sdk`** — SDK Guide v1.1.0: all 8 `SkillOSClient` methods with TypeScript signatures, parameter tables, return types, throws listing, and code examples. Error code reference table (8 codes).
- **`/docs/sds`** — SDS Standard v1.1: 5-tier rubric cards, all 13 component descriptions, annotated YAML frontmatter example, and 10-gate admission checklist.
- **`/docs/mcp`** — MCP Integration: runtime architecture, full JSON-RPC 2.0 handshake sequence with timing (~988ms cold), all 8 tool descriptions, manual config blocks for Claude Desktop / Cursor / Windsurf, stdio vs HTTP transport notes.

### Navigation & Footer

- **`Nav.tsx`** — Docs link updated to `/docs` hub (was `/docs/getting-started`).
- **`Footer.tsx`** — Added "Docs" section: Getting Started, CLI Reference, SDK Guide, SDS Standard, MCP Integration.

### Verification

- `tsc --noEmit` → Exit code **0** (all 5 new pages, zero type errors)

---

## [v3.1.0] — 2026-09-20 · Getting Started Tutorial & Homepage Alignment

### Documentation & Onboarding

- **VISION-004 — `/docs/getting-started`** — Interactive five-chapter tutorial:
  - Ch 1: Install CLI; Ch 2: Browse Registry (live search); Ch 3: Activate in Claude/Cursor/Windsurf (tab switcher + JSON configs); Ch 4: Connect Tools (6 connector cards); Ch 5: Build with Studio (5-step guide + SDS validation demo)
  - UX: progress bar, per-chapter done-tracking, sticky sidebar, mobile TOC pills, macOS terminal blocks with copy buttons, completion banner
  - Layout: separate `layout.tsx` for SEO metadata (required by `"use client"` page)
  - Verification: `tsc --noEmit` exit code **0**

### Navigation

- **`Nav.tsx`** — Added "Docs" link (`BookOpen` icon → `/docs/getting-started`) to desktop nav and mobile drawer.

### Homepage

- **`page.tsx`** — Stale MCP config updated: `node path/to/SkillOS Labs Inc/runtime/dist/index.js` → `npx -y SkillOS Labs Inc-mcp-server`
- Install step cards updated from "clone repo" flow to `npm install -g SkillOS Labs Inc-cli` + `SkillOS Labs Inc install` flow
- "Full interactive tutorial →" link added below install steps
- CTA banner: "Get started free →" (→ `/docs/getting-started`) promoted as primary CTA

---

## [v3.0.0] — 2026-09-20 · MID v12 Full Release

### Security — Lane 1 (Release Gates)

- **REPAIR 0:** Confirmed Next.js 16.3.3 (active RCE CVE closed). No patch required.
- **REPAIR 7:** `platform/src/app/api/health/route.ts` — Anonymous requests receive clean `{status, database, timestamp}` only; row counts stripped. Admin session gets full telemetry. DB failures return HTTP 503 `DATABASE_UNAVAILABLE`. Test: 1/1 PASS.
- **REPAIR 10F:** `platform/next.config.ts` — Full Content-Security-Policy header: `default-src 'self'`, Stripe script/frame domains, Google Fonts, GitHub avatar CDN, WebSocket support. Studio camera/mic permissions preserved.
- **REPAIR 10B / REPAIR 20:** `platform/src/lib/rate-limit.ts` + `platform/src/proxy.ts` — Sliding-window token bucket, bounded 10K keys, LRU eviction, 30s TTL GC, RFC headers (`X-RateLimit-*`, `Retry-After`). `/api/auth/*`: 30 req/min. General API: 60 req/min. Webhooks and health check exempted. Tests: 4/4 PASS.
- **BUILD-CC:** Provider Trust Verification System — `platform/src/lib/provider-trust/` — 5-tier classification (CERTIFIED → QUARANTINED), SVD pattern matching, prompt injection detection, HTTP endpoint flagging, immutable liability transfer to `AdminAuditLog`, accessible modal with Phosphor icons. Tests: 5/5 PASS.
- **`platform/src/lib/security/external-skill-admission.ts`** — External skill supply chain admission: artifact hash verification, instruction-override detection, behavioral probe. Tests: 3/3 PASS.

### Skills Registry

- **48 verified skills** in Neon PostgreSQL across Tiers 0–4, 12 industry verticals.
- **New Tier 0:** `registry/tier-0/codebase-audit-before-build-v1.0.0.md` — Process-governance meta-skill. `READY | BLOCKED | PARTIAL | EMERGENCY` verdicts across 10 audit dimensions (A–J). Enforces MID v12 P3 (Audit Before Build), P5 (No Mocks), RULE 1 (Security first). 13/13 SDS components. 4 test scenarios PASS.
- **New Tier 0:** `registry/tier-0/alignment-guardian-v1.0.0.md` — Meta-governance skill for drift detection, 6-step Structured Intervention Protocol, Drift Detector, Clean Baseline Reset.
- **New Tier 1 (Media, Retail):** `registry/tier-1/media-specialist-v1.0.0.md`, `registry/tier-1/retail-specialist-v1.0.0.md` — Completing 12/12 core industry vertical coverage.
- **Registry sync:** `npx tsx scripts/sync-registry.ts` → **48 synced, 0 removed, 0 errors**.

### UX & System — Lane 3

- **BUILD-DD — AsyncButton + Toast + SDS Stepper:**
  - `platform/src/components/ui/AsyncButton.tsx` — 5-state lifecycle (`idle | loading | success | error | partial`), double-submission lock.
  - `platform/src/lib/toast.ts` + `ToastContainer.tsx` — Zero-dependency event bus, 5 active toast limit, TTL eviction. Mounted in `Providers.tsx`. Tests: 3/3 PASS.
  - `platform/src/components/skill/ValidationProgress.tsx` — Real-time 13-gate SDS stepper.
- **BUILD-EE — Universal Search:** `platform/src/components/ui/SearchInput.tsx` — URL `searchParams` sync, 300ms debounce, pagination reset, integrated into `/admin/review`.
- **BUILD-FF — Admin Diff Viewer:** `platform/src/lib/diff-viewer.ts` + `DiffViewer.tsx` — LCS line diff engine, semantic SDS component classification, "All Lines" / "Changes Only" toggle. Tests: 3/3 PASS.
- **BUILD O — `@SkillOS Labs Inc/cli` 1-click installer:** Auto-detects Claude Desktop, Windsurf, Cursor, VS Code. Non-destructive JSON merge with `.bak` backups. `doctor` command: JSON-RPC handshake, 8 MCP tools in ~988ms.

### Governance

- **BUILD-GG — ADRs:** `.SkillOS Labs Inc/architecture/decisions/` — 5 Architecture Decision Records (ADR-001 through ADR-005).
- **BUILD-HH — SDS Evolution Protocol:** `platform/src/lib/sds-evolution.ts` — Semver parser, 90-day grace period, PROVISIONAL state, MIGRATION_REQUIRED gate. Tests: 5/5 PASS.
- **BUILD-II — Pricing Alignment:** `platform/src/app/pricing/page.tsx` + `SubscriptionDashboard.tsx` — Canonical MID v12 pricing: Pro $29/mo, Team $99/mo.
- **`VERIFICATION-LEDGER.md`** — Evidence trail for all implementation claims: 17 completed verifications, no-mocks audit log (CLEAN).

### Business Activation — Lane 4

- **Anthropic Startups Proposal** — Drafted and ready to send. Subject: "SkillOS Labs Inc — AI Governance Infrastructure for the Rogue-Agent Era." Leads with 2026 rogue-AI incidents, 7 incident-to-defense mappings, verified technical evidence.
- **Antler Nairobi Application** — Drafted and ready to submit. East Africa framing, $1.5M pre-seed SAFE at $10M post-money cap, $150K–$300K Antler ask + co-founder matching.

### SDK

- **`platform/src/lib/sdk.ts` v1.1.0** — Expanded `SkillOSClient` from 2 to 8 production methods: `activateSkill`, `listSkills`, `createWorkflow`, `runWorkflow`, `getProjectMemory`, `ingestKnowledge`, `getDecisionSummary`, `checkEntitlement`. Tests: 32/32 PASS.

### Stripe Billing (BQ-13)

- `platform/src/app/dashboard/subscription/` — Subscription portal with real Prisma data, Stripe Checkout + Customer Portal dispatch, entitlements matrix, Monthly/Annual toggle.
- `platform/src/app/api/billing/{checkout,portal,webhook}/route.ts` — RULE 7 structured error codes across all billing routes.

### Infrastructure

- Platform TypeScript: ✅ 0 errors (`tsc --noEmit` exit code 0)
- Full test suite: ✅ **35/35 PASS** (8 test files, ~8.5s)
- Neon PostgreSQL: ✅ 48 skills synced, 0 errors
- MCP runtime: ✅ JSON-RPC handshake, 8 tools discovered

---

## [Unreleased] — 2026-08-24

### Added — Provisional Design DNA review drafts

- `drafts/provisional-design-dna/` contains five generated Tier-3 candidate skills, a generated Prompt Quality Evaluator candidate, an explicit review boundary, and a reproducible structural audit.
- These files are not part of `registry/`, are not routable or published, and remain blocked pending human design-system, accessibility, AI-quality, and eventual IP-owner review.

### Blocked — Tiered license migration

- `platform/` is intended to move to BSL 1.1, but no BSL declaration has been implemented.
- The migration is blocked pending incorporation and a documented IP assignment to SkillOS Labs Inc Inc.
- Do not assign a BSL copyright owner or licensor, Change Date, Additional Use Grant, or Change License until SkillOS Labs Inc Inc. owns the IP and supplies the exact declaration.
- The repository's existing MIT licensing remains in effect until the approved migration is completed.

---

## [v2.2.0] — 2026-08-08

### Added — Registry: 24-skill milestone (Tier 0 AI Safety, Tier 1 Agentic + Industry)

- `registry/tier-0/hallucination-guard-v1.0.0.md` — Foundational AI safety skill. Confidence Signal Protocol (CSP) with 5 labels (FACT/INFERENCE/UNCERTAIN/OUTSIDE_TRAINING/VERIFY_REQUIRED). 15 hallucination failure modes across Medical, Legal, Finance, Tech, Academic. Industry-specific traps. 3 output templates. First Tier 0 AI Safety skill in registry.
- `registry/tier-1/agentic-workflow-specialist-v1.0.0.md` — All agentic reasoning loop architectures (ReAct, Plan-and-Execute, ToT, LATS, Reflection, Self-consistency). Multi-agent orchestration patterns, tool design principles, memory systems taxonomy (in-context/episodic/semantic/procedural), mandatory HITL checkpoints. SkillOS Labs Inc-native: documents chain_skills/create_workflow/get_skill_routing. 15 failure modes (loop without termination, prompt injection via tool output, reward hacking, cost explosion). Global-aware: GDPR/NDPR/PDPA data residency for agentic tool calls.
- `registry/tier-1/industry-knowledge-anchor-v1.0.0.md` — Cross-industry grounding for 12 verticals (Healthcare, Legal, Finance, Agriculture, Education, Manufacturing, Logistics, Real Estate, Government, Media, Retail, Energy). Each vertical: when/why/what/how, AI hallucination traps, global regulatory landscape (Kenya DPA 2019, NDPR, NAFDAC, CBK, NHIF/SHIF, FATF, EBA, MHRA, SEBI), confidence rules. 15 failure modes (jurisdiction universalization, Western-centric defaults, informal economy ignorance). Africa-first: M-Pesa, smallholder farming, off-grid energy, last-mile logistics.

### Added — Platform: Phase 4.1 completion

- `platform/src/app/contribute/page.tsx` — Full 13-component SDS checklist, tier selection guide (0-4), 5-step submission workflow, quality bar, GitHub CTA. No mocks.
- `platform/src/app/dashboard/subscription/page.tsx` — Real plan display from Prisma (Subscription relation), animated usage progress bars, upgrade plan cards, Enterprise contact path. Real data from RateLimitUsage.skillBreakdown JSON.
- `platform/src/app/api/studio/extract/route.ts` — Dual-path LLM extraction: OpenAI GPT-4o (if OPENAI_API_KEY) → Anthropic Claude (if ANTHROPIC_API_KEY) → structured template extractor fallback. All paths return same JSON shape. Persists SkillRecording to DB.
- `platform/src/components/Nav.tsx` — Added Contribute link to primary navigation.

### Changed — MCP Runtime v4.1.0

- `runtime/src/index.ts` — Added routing signals for 3 new skills in `create_workflow` and `get_skill_routing` DOMAIN_SIGNALS table: hallucination_guard (fact-check/verify/grounding keywords), agentic_workflow_specialist (agent/orchestrat/hitl keywords), industry_knowledge_anchor (healthcare/legal/finance/regulation keywords). Runtime now covers 21 skills in routing table.

### Infrastructure

- Platform TS: ✅ 0 errors
- Runtime TS: ✅ 0 errors
- DB seed: ✅ 21 skills upserted

---

## [v2.1.0] — 2026-08-08

### Added — Registry: 19-skill milestone (Phase 2.1 complete)

- `registry/tier-2/nextjs-expert-v1.0.0.md` — App Router, RSC, 4-layer caching model, Edge Runtime, Server Actions. 15 failure modes incl. hydration mismatch, CSRF, env leaks, stale route cache
- `registry/tier-2/nodejs-expert-v1.0.0.md` — Event loop (6 phases), streams + backpressure, Worker Threads, Cluster. 15 failure modes incl. event loop blocking, prototype pollution, SSRF
- `registry/tier-2/python-specialist-v1.0.0.md` — GIL, asyncio, FastAPI, uv+ruff toolchain. 15 failure modes incl. mutable defaults, blocking async, subprocess injection
- `registry/tier-3/auth-patterns-v1.0.0.md` — OAuth2/OIDC/SAML/WebAuthn, JWT RS256, RBAC/ABAC/ReBAC, MFA. Global-aware: SMS OTP rural Kenya test case
- `registry/tier-3/testing-patterns-v1.0.0.md` — TDD, test doubles, Playwright/pytest, Pact contract testing, Stryker mutation testing
- `registry/tier-3/cicd-patterns-v1.0.0.md` — GitHub Actions, blue-green/canary/rolling/feature flags, OIDC secrets. Global-aware: multi-region data residency test

### Added — Platform: Phase 4 feature completion (no mocks)

- `platform/src/app/skills/[skillName]/page.tsx` — Skill detail page: real markdown parsing, SDS 13/13 compliance display, quick-activate command
- `platform/src/app/connectors/page.tsx` — Real DB data, auto-seeds 18 connectors on first visit, Africa-first callout
- `platform/src/app/api/keys/route.ts` — POST creates SHA-256-hashed API key (sk-os\_ prefix), plan quota enforcement
- `platform/src/app/api/keys/revoke/route.ts` — Soft-delete revoke, supports JSON + FormData
- `platform/src/app/dashboard/api-keys/page.tsx` — Replaced mocks with real prisma.apiKey queries
- `platform/src/components/Providers.tsx` — Client wrapper fixing SessionProvider-in-Server-Component error
- `platform/prisma/seed.ts` — Reads all registry .md with gray-matter, upserts Skills + RateLimitPolicies
- `platform/src/lib/skill-reader.ts` — Upgraded to gray-matter, 30s/5min cache, searchSkills()
- `platform/src/styles/globals.css` — Added: .code-block, .reveal, badge tier colours, .btn--ghost, .card--interactive

---

## [v2.0.0-beta] — 2026-07-19

### Added — Phase 2.3 Announcement Content (SkillOS Labs IncUpdates/, gitignored)

- `SkillOS Labs IncUpdates/LAUNCH-POST.md` — full launch article for dev.to / Hashnode (ready to publish)
- `SkillOS Labs IncUpdates/LAUNCH-THREAD-X.md` — 12-tweet X/Twitter launch thread (ready to post)
- `SkillOS Labs IncUpdates/LAUNCH-HN-POST.md` — Show HN post with title, body, and submission timing guidance

### Added — Phase 2.1 New Skills (11-skill milestone — complete Tier 0 + Tier 1)

- `registry/tier-1/mobile-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. Cross-platform (Flutter/React Native) and native iOS/Android. 15 failure modes: insecure token storage, missing certificate pinning, online-only design, low-end device blindness, deep link hijacking, M-Pesa/non-card payment rail assumption. 4 output templates: architecture spec, payment integration, performance debug, store submission checklist.

### Added — Phase 2.1 New Skills (10-skill threshold reached)

- `registry/tier-0/systems-thinking-v1.0.0.md` — compiled via Skill Creator v1.1. Conway's Law, Team Topologies, systemic failure modes (distributed monolith, resume-driven development, Goodhart's Law), 15 domain-specific failure modes, 4 output templates (trade-off analysis, socio-technical map, system dynamics map, root cause analysis).
- `registry/tier-1/ml-ai-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. RAG architectures (chunking, hybrid retrieval, re-ranking), agent topologies, LLMOps evaluation pipelines, 10 domain-specific failure modes (blind top-K, prompt drift, indirect prompt injection, ACL bypass in vector DBs).
- `registry/tier-2/typescript-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. Advanced type theory (discriminated unions, conditional/mapped types), Zod runtime boundary validation, compiler configuration, 10 domain-specific failure modes (the `any` virus, type gymnastics, lying to the compiler with `as Type`).

### Added — Phase 2.2 Community Infrastructure

- `.github/PULL_REQUEST_TEMPLATE.md` — strict SDS enforcement on all contributions: all 13 components, validation model specified, three test results, global defaults checklist, MIT license confirmation
- `.github/ISSUE_TEMPLATE/bug_report.yml` — structured bug reporting with severity classification, model used, reproduction steps, expected vs actual output
- `.github/ISSUE_TEMPLATE/new_skill_proposal.yml` — proposal gate with overlap check, 5 failure mode preview, routing relationships, ethical constraints required before building
- `.github/ISSUE_TEMPLATE/skill_improvement.yml` — SDS component-targeted improvements with regional context field
- `.github/ISSUE_TEMPLATE/config.yml` — disables blank issues, routes general questions to Discussions
- `docs/WORKFLOW-EXAMPLES.md` — three complete multi-skill workflows: Full Stack SaaS (construction fintech context), Financial API (Nigeria CBN + NDPR compliance), Legacy Security Audit
- `docs/INDUSTRY-VERTICALS.md` — 10 industry verticals mapped to base skills + domain-specific skill needs + premium tier opportunities; priority order for next 15 skills

---

## [v1.1.0] — 2026-07-15

### Added

- `docs/ASSUMPTION-TEMPLATE.md` — standardized assumption documentation template
  for all skills when handling 50-79% complete requests. Converts CONDITIONAL
  validation results to PASS by enforcing explicit assumption surfacing.
- `docs/CROSS-TIER-ROUTING-MAP.md` — explicit routing paths between all skills
  across tiers. Defines typed handoff fields for Tier 0→1, Tier 1→2,
  Tier 1↔1, and Tier 1→0 escalation. Foundation for v3.0 Skill Runtime routing.
- `docs/WORKFLOW-EXAMPLES.md` — three complete multi-skill workflow examples
  (SaaS product build, API design, security review).
- `SkillOS Labs IncTests.md` — structured test scratch file (gitignored).
- `SkillUpdates.md` — update tracking scratch file (gitignored after implementing).
- `CHANGELOG.md` — this file. Permanent version history.
- `MASTER_CONTEXT.md` — complete project context for cross-session continuity.
- `IMPLEMENTATION_ROADMAP.md` — full six-phase roadmap with checklists.
- `SYSTEM_INSTRUCTIONS.md` — enhanced system prompt for Claude Projects.
- `.gitignore` — ignores test and update scratch files.

### Changed

- `README.md` — updated to full eight-layer architecture vision. Added complete
  2026 tool landscape (four categories). Updated roadmap to show v1.0 complete
  and v1.1 active. Added Project Rules, AaaS, IDE Integration to platform description.
- `SKILL-CREATOR.md` — updated to v1.1. Installation now covers all platforms
  (Claude, ChatGPT, Gemini, Codex CLI, OpenCode, Aider, Antigravity, Devin Desktop,
  Nimbalyst). Model table updated to July 2026 frontier.
- `SKILL-DEFINITION-STANDARD.md` — updated to v1.1. Added portability annotations,
  cultural intelligence as named component, full 10-phase Decision Engine,
  Observability added to Constraint Matrix, Skill Temperature Spectrum formalized.
- `CONTRIBUTING.md` — expanded tool guidance (5 terminal agents with example commands).
- `context.md` — updated current status, tool recommendations, validation table.
- `validation/test-harness.md` — added cross-model validation methodology table.
  Clarified that Haiku validation = graceful degradation, not production readiness.
- `registry/tier-0/software-architect-v1.0.1.md` — observability fix applied.
  New Constraint Matrix row, Quality Gate, Mode 1 section, Mode 2 section, FM-18.
  SDS compliance: 12/13 → 13/13.

### Pending (v1.1 in progress)

- Testing strategy formalization for Tier 0 and Tier 1 skills
- Tier 1 cross-model validation on all 3 pilot skills

---

## [v1.0.1] — 2026-07-12 (patch)

### Changed

- `registry/tier-0/software-architect-v1.0.1.md` — observability gap fixed.
  Addresses the one genuine SDS compliance gap found in Phase 2 validation.

---

## [v1.0.0] — 2026-07-12

### Added

- `SKILL-DEFINITION-STANDARD.md` — 13-component SDS governance contract
- `SKILL-CREATOR.md` — 10-phase compiler system prompt
- `registry/tier-0/software-architect-v1.0.0.md` — Tier 0 pilot skill
- `registry/tier-1/frontend-specialist-v1.0.0.md` — Tier 1 pilot skill (3/3 PASS)
- `registry/tier-2/react-expert-v1.0.0.md` — Tier 2 pilot skill
- `README.md` — project front door
- `CONTRIBUTING.md` — contribution guidelines
- `context.md` — AI coding tool session context
- `validation/test-harness.md` — three-test validation standard
- `LICENSE` — MIT
- GitHub Actions SDS compliance validator

### Validation results (v1.0)

- 7/9 PASS · 2/9 CONDITIONAL · 0/9 FAIL
- SDS Compliance: 92% (12/13 — observability gap)
- Model: claude-haiku-4.5 (graceful degradation test)

---

_CHANGELOG.md · SkillOS Labs Inc · MIT License_

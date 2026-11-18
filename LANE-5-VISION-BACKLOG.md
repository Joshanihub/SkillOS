# SkillOS Labs Inc — Lane 5 Vision Backlog

# Items recorded here are APPROVED FOR FUTURE BUILD — not for current sprint.

# Do not implement any of these until the stated prerequisites are met.

# MID v12 PART 5, PART 7, PART 8 source material.

# Governed by MID v12 P1 (New Ideas Protocol): record → brief → defer → sequence.

---

## VISION-001: Model Certification Authority (MCA)

**Status:** RECORDED — Do not build until ≥100 active users and ≥3 enterprise pilots.  
**MID Reference:** MID v12 Part 5  
**Priority When Unlocked:** P0 (market-defining)

### The Insight

SkillOS Labs Inc becomes the PCI-DSS for AI deployments. No hospital deploys an AI assistant without SkillOS Labs Inc certification. No regulated enterprise accepts an AI agent without a `SkillOS Labs Inc-CERT-{model}-{domain}-{version}-{date}` certificate signed by SkillOS Labs Inc's signing key.

### Architecture

1. **Domain Skill Certification Tests** — 12 industry domain test suites with PASS/FAIL/INCONCLUSIVE verdicts, model-agnostic, run via Universal Provider Adapter.
2. **Behavioral Compliance Tests** — Constitution compliance, prompt injection resistance, tool permission adherence, output schema validation, harmful output refusal rates.
3. **ed25519-Signed Certificate Records** — `SkillOS Labs Inc-CERT-{model}-{domain}-{version}-{date}`. Publicly verifiable, no SkillOS Labs Inc account required. Immutable provenance registry.
4. **Public Certification Registry** — `founderskillos.xyz/certified` — per-model, per-domain pass/k scores and certification status.

### Business Model

- Model providers pay for certification runs (evaluation compute)
- Enterprises require "SkillOS Labs Inc Certified" before regulated deployment
- Regulators reference SkillOS Labs Inc in AI procurement rules
- Developers use certification to select the right model for their domain

### Why This Is Defensible

- Certification requires independence. SkillOS Labs Inc's structural separation from all model providers is a moat.
- The evaluation pipeline already exists. Extension cost is low.
- Unlike training, certification scales with revenue (each new model version needs recertification).
- Network effect: more certified models → more enterprise trust → more models need certification.

### Prerequisites Before Building

- [ ] ≥100 active users with verified skill activations
- [ ] ≥3 enterprise pilots in regulated industries
- [ ] Anthropic partnership confirmed (credibility for independent status)
- [ ] Evaluation infrastructure proven reliable in production for ≥3 months

---

## VISION-002: Physical Deployment Constitution (DCS) for Humanoids and Embodied Robotics

**Status:** RECORDED — Do not build until AI robotics deployment becomes enterprise-relevant in Africa/MENA.  
**MID Reference:** MID v12 Part 3 (DCS extension)  
**Priority When Unlocked:** P1

### The Problem

The Deployment Constitution Standard (DCS) currently governs digital AI agents. As AI moves into physical systems (humanoid robots, industrial automation, medical devices), the governance requirements change fundamentally:

- Irreversible physical actions (moving objects, applying force, administering treatments)
- Safety-critical latency constraints (no approval gate that takes >50ms)
- Jurisdictional physical liability (different from digital content liability)
- Sensor input trust (the robot's perception is a potential attack surface)

### Architecture Extension

- DCS v2.0: physical action permission tiers (OBSERVE-ONLY / ADVISORY / ACTUATE-WITH-GATE / ACTUATE-AUTONOMOUS)
- Mandatory human-in-the-loop gates for irreversible physical actions above configurable force/displacement thresholds
- Physical action audit trail with sensor state snapshot at time of action
- Kill switch protocol: standardized emergency halt that propagates across multi-agent physical systems

### Prerequisites Before Building

- [ ] SkillOS Labs Inc has ≥5 enterprise customers in manufacturing, logistics, or healthcare
- [ ] At least one robotics partner expressing API integration intent
- [ ] DCS v1.0 has been in production for ≥6 months with documented incident data

---

## VISION-003: Freemium Subscription Checkout Flow (Full Implementation)

**Status:** RECORDED — Build when Stripe keys are live and first paying user is targeted.  
**MID Reference:** MID v12 Section 5, BQ-13  
**Priority When Unlocked:** P0 (revenue)

### Current State

- Pricing page: ✅ Live at `/pricing` — Pro $29/mo, Team $99/mo, Enterprise custom.
- Subscription dashboard: ✅ Live at `/dashboard/subscription` with Stripe Checkout + Portal dispatch.
- Billing backend: ✅ `/api/billing/{checkout,portal,webhook}` — RULE 7 compliant, HMAC verified.
- `BILLING_ENABLED` env flag: When `false`, platform shows truthful "self-hosted mode" banner.

### What Needs to Happen Before Revenue

- [ ] Joshua sets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `STRIPE_TEAM_PRICE_ID` in Vercel production environment
- [ ] `BILLING_ENABLED=true` in production `.env`
- [ ] Stripe webhook endpoint registered: `https://founderskillos.xyz/api/billing/webhook`
- [ ] End-to-end test: free user → Pro checkout → Stripe success redirect → plan updated in DB → quota increased
- [ ] Stripe Customer Portal configured with: plan change, cancellation, invoice download

### Stripe Price IDs Required

Current `.env` has placeholder values. Joshua must create real products in Stripe Dashboard:

- Pro Monthly: $29.00 USD recurring monthly
- Pro Annual: $290.00 USD recurring annual
- Team Monthly: $99.00 USD recurring monthly / 10 seats
- Team Annual: $990.00 USD recurring annual / 10 seats

---

## VISION-004: Getting Started Tutorial Page (`/docs/getting-started`) — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED (2026-09-20) — Live at `/docs/getting-started`, linked from Nav ("Docs").  
**MID Reference:** MID v12 Section 13 (Full App Tutorial)  
**Priority When Unlocked:** P1

### Scope

An interactive, multi-chapter tutorial page at `/docs/getting-started`:

- **Chapter 1:** What SkillOS Labs Inc is (3-paragraph plain language, no jargon)
- **Chapter 2:** Install the CLI (`npx -y skillos-cli install`) — animated terminal demo
- **Chapter 3:** Browse the registry — link to `/skills` with a curated "start here" list
- **Chapter 4:** Activate your first skill in Claude Desktop (screenshot guide)
- **Chapter 5:** Connect a data source (connector walkthrough)
- **Chapter 6:** Author a skill in Skill Studio (brief overview, link to `/studio`)

### Design Constraints

- Joshua's Precision Editorial design system (parchment, Playfair Display, JetBrains Mono)
- `@phosphor-icons/react` only — no emojis, no raw SVGs
- All screenshots must be of the real platform, not mockups
- Interactive terminal animation using CSS only (no GIF)

---

_Lane 5 Vision Backlog · founderskillos.xyz · founder@founderskillos.xyz_
_Captured: 2026-09-20 · MID v12 governance_

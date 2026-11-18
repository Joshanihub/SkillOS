# SkillOS Analytics & Campaign Attribution Architecture (Brief 10 Design)

**Status:** Proposed (Phase 1 Decision Document — Pending Joshua's Approval)  
**Author:** Antigravity  
**Date:** November 18, 2026  
**Target Environment:** Vercel (Hobby/Free Plan) + Neon PostgreSQL (Free Tier)  

---

## 1. Executive Summary & Constraints

SkillOS requires campaign attribution and funnel visibility to evaluate organic distribution and community traction across 10 developer platforms without compromising site performance or user privacy.

### Binding Constraints & Verified Facts
1. **Zero Added Cost ($0 Budget):** All candidate services must operate entirely within perpetual free tiers.
2. **Vercel Hobby Limitations (Verified):**
   - Vercel Web Analytics does **not** capture UTM parameters on Hobby or Pro plans (requires Web Analytics Plus at $10/month or Enterprise).
   - Vercel Web Analytics has a hard 2,500 monthly event limit on Hobby, pausing collection when reached.
   - Vercel Hobby is formally restricted to non-commercial, personal use.
3. **Performance Budget (Zero TBT Regression):** Saved Lighthouse baselines show that Total Blocking Time (TBT) is sensitive to main-thread execution. Third-party scripts must never execute in the critical rendering path.
4. **Strict Consent Gating (Brief 7 Architecture):** Under no circumstance may any analytics script execute, third-party network connection initiate, or attribution cookie persist without active user opt-in (`analytics: true` in `skillos_consent`).
5. **Ad-Blocker Resilience:** Approximately 30–40% of developers use content blockers (uBlock Origin, Brave Shields, Pi-hole) which block known analytics domains (including PostHog and Umami). Core conversion funnel metrics (**signup**, **API key creation**, and **first MCP activation**) must be recorded server-side to remain 100% accurate.

---

## 2. Vendor Comparison & Architectural Recommendation

### Evaluated Candidates (Official Documentation Facts — Nov 2026)

| Candidate | Free Tier Allowance | UTM Tracking | Conversion Funnels | Cookieless / Consent Support | Script Weight (gzip) | Data Residency | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **PostHog Cloud (EU)** | 1,000,000 events/mo | Native auto-capture | Native multi-step funnels | `persistence: 'memory'` cookieless mode; opt-in APIs | ~28–45 kB gzipped | EU (Frankfurt `eu-central-1`) | **RECOMMENDED (Primary)** |
| **Umami Cloud** | 100,000 events/mo | Native query parsing | Custom events / funnels | 100% cookieless daily hash | ~2.0 kB gzipped | US / EU Cloud | Viable alternative (tight 100k cap; API gated on Free) |
| **First-Party Neon Collector** | 0.5 GB Neon quota (< 25 MB for 100k users) | Custom via `skillos_attr` cookie | 100% deterministic SQL join | Native Brief 7 integration; zero 3rd-party cookies | **0 kB** (zero external script) | AP-Southeast-1 (Neon) | **RECOMMENDED (Conversion Core)** |
| **Cloudflare Web Analytics** | Unmetered | **NO** (strips query strings) | **NO** | 100% cookieless | ~4.0 kB gzipped | Global Edge | **DISQUALIFIED** (Fails UTM & Funnel goals) |
| **Plausible Cloud** | **None** (Paid only, 30-day trial) | Native | Native | 100% cookieless | ~0.8 kB gzipped | EU (Hetzner) | **DISQUALIFIED** ($0 cost violated) |
| **Plausible Self-Hosted** | Unlimited (Open Source) | Native | Native | 100% cookieless | ~0.8 kB gzipped | Self-hosted | **DISQUALIFIED** (High infrastructure overhead) |

### Recommended Architecture: Dual-Engine Model
To achieve the best combination of rich visualization and unbreakable measurement:
1. **Top-of-Funnel & Traffic Discovery (PostHog Cloud EU):** Handles client-side pageviews, session paths, and referral exploration. Loaded **only after consent**, lazily via `requestIdleCallback`. Autocapture, session recording, and heatmaps are completely disabled.
2. **Deterministic Funnel & Attribution Core (First-Party Database):** Captures first-touch attribution into a consent-gated `skillos_attr` cookie. Emits conversion events (`signup_completed`, `api_key_created`, `mcp_first_activation`) **server-side from PostgreSQL transactions**. These events are ad-blocker immune and dual-emitted to PostHog EU API and the local database for instant CLI reporting.

---

## 3. Client-Side Loading & Consent Lifecycle

```mermaid
flowchart TD
    Visit[Visitor arrives with ?utm_source=x&...] --> GPC{DNT or GPC Enabled?}
    GPC -- Yes --> NoAnalytics[Suppress all analytics; no cookies written]
    GPC -- No --> CheckConsent{Brief 7 Consent State}
    
    CheckConsent -- Not Decided --> CookielessMem[PostHog uninitialized; zero cookies]
    CheckConsent -- Essential Only --> NoAnalytics
    CheckConsent -- Analytics Opt-in --> SetAttrCookie[Set skillos_attr first-party cookie]
    SetAttrCookie --> IdleLoad[Wait for requestIdleCallback / load event]
    IdleLoad --> LoadPostHog[Load posthog-js snippet from eu.posthog.com]
    LoadPostHog --> SendPageview[Capture pageview with UTM properties]
```

### Loading Rules & Privacy Safeguards
1. **Browser Signals:** If `navigator.doNotTrack === "1"` or `navigator.globalPrivacyControl === true`, analytics collection is suppressed immediately, regardless of stored cookie states.
2. **Timing:** PostHog script loading is deferred using `window.addEventListener('load', ...)` and `requestIdleCallback(...)`. It never competes with Largest Contentful Paint (LCP) or First Contentful Paint (FCP).
3. **Hardcoded PostHog Config:**
   ```typescript
   posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
     api_host: 'https://eu.i.posthog.com',
     ui_host: 'https://eu.posthog.com',
     autocapture: false,                  // No DOM scraping, clicks, or input capture
     capture_pageview: false,             // Manually triggered after route transition
     capture_pageleave: false,
     disable_session_recording: true,     // Strictly disabled
     persistence: 'localStorage+cookie',  // Only used after user consented
     respect_dnt: true,
     secure_cookie: process.env.NODE_ENV === 'production',
   });
   ```

---

## 4. First-Touch Attribution Schema & Cookie Specification

### `skillos_attr` Cookie Specification
- **Name:** `skillos_attr`
- **Domain:** First-party (`founderskillos.xyz` or local host)
- **Duration:** 60 days
- **Security:** `SameSite=Lax`, `Secure` (in production), `HttpOnly=false` (readable by client bootstrap script)
- **Payload Format:** JSON serialized string
  ```json
  {
    "source": "x",
    "medium": "social",
    "campaign": "2026-11-updates-launch",
    "content": "thread-1",
    "term": null,
    "referrer": "t.co",
    "landing": "/",
    "timestamp": 1731919200000
  }
  ```
- **Attribution Rule:** **First-touch wins.** If `skillos_attr` is already present in the browser, an incoming campaign visit does not overwrite it within the 60-day attribution window.

### Additive Database Schema Diff (Prisma)
To store attribution cleanly without mutating core user tables or risking data locks:

```prisma
// Additive model: UserAttribution
model UserAttribution {
  id              String    @id @default(cuid())
  userId          String    @unique
  utmSource       String?
  utmMedium       String?
  utmCampaign     String?
  utmContent      String?
  utmTerm         String?
  referrerHost    String?
  landingPath     String?
  touchTimestamp  DateTime?
  consentedAt     DateTime  @default(now())
  createdAt       DateTime  @default(now())

  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([utmCampaign])
  @@index([utmSource])
}
```

- **Nullable & Additive:** Every column is optional.
- **Unattributed Signups:** If a user signs up without consent or with no UTM parameters, the `UserAttribution` row is either omitted or stores null values, allowing deterministic conversion rate calculations (`attributed_signups / total_signups`).
- **Cascade Deletion:** When a user invokes account deletion under privacy rights, their attribution data is automatically expunged.

---

## 5. Server-Side Conversion Funnel Events

Conversion events represent critical business milestones and are executed in backend server actions / API route handlers:

```
Step 1: Inbound Visit (Client: Pageview + skillos_attr)
             │
             ▼
Step 2: User Signup (Server: signup_completed + DB insert UserAttribution)
             │
             ▼
Step 3: Key Creation (Server: api_key_created)
             │
             ▼
Step 4: First Activation (Server: mcp_first_activation)
```

| Event Name | Trigger Location | Trigger Condition | Properties |
| :--- | :--- | :--- | :--- |
| `signup_completed` | `platform/src/lib/auth.ts` | After new `User` record creation in DB | `userId`, `utm_source`, `utm_campaign`, `has_consent` |
| `api_key_created` | `platform/src/app/api/auth/api-keys/route.ts` | When user generates their first API key | `userId`, `keyId`, `is_first_key: true` |
| `mcp_first_activation` | `platform/src/app/api/mcp/route.ts` | When an agent executes its first skill call | `userId`, `skillSlug`, `activationId` |

These server events call PostHog's server-side HTTP API (`https://eu.i.posthog.com/capture/`) asynchronously without blocking the user response.

---

## 6. Operator Funnel Report Tool (`scripts/funnel-report.mjs`)

A lightweight, read-only Node script run by the operator from the terminal:

```bash
node scripts/funnel-report.mjs --campaign=2026-11-updates-launch
```

### Sample Output Format:
```
================================================================================
SKILLOS FUNNEL ATTRIBUTION REPORT
================================================================================
Campaign: 2026-11-updates-launch
Date Range: 2026-11-01 to 2026-11-18
--------------------------------------------------------------------------------
Platform (Source) | Visits* | Signups | API Keys | 1st Activation | Conversion
--------------------------------------------------------------------------------
x                 |    1,420 |      84 |       38 |             22 | 1.55%
linkedin          |      890 |      62 |       31 |             19 | 2.13%
bluesky           |      410 |      29 |       14 |              8 | 1.95%
hn                |    3,200 |     142 |       75 |             48 | 1.50%
(direct / none)   |      N/A |      55 |       21 |             12 | N/A
--------------------------------------------------------------------------------
TOTAL             |    5,920 |     372 |      179 |            109 | 1.84%
================================================================================
* Visit counts retrieved from PostHog EU API (consented visitors only).
Conversion = (1st Activation / Visits).
```

---

## 7. Privacy Page Updated Copy (`/privacy`)

The following additions will be incorporated into `platform/src/app/privacy/page.tsx`:

> ### Analytics & Campaign Attribution
> We collect privacy-respecting website analytics to understand which developer communities find SkillOS useful and to measure product conversion.
> 
> - **Provider:** PostHog Cloud, hosted within the European Union (Frankfurt, Germany).
> - **Opt-In Requirement:** Analytics scripts and campaign tracking cookies (`skillos_attr`) are loaded **only** if you grant permission by selecting "Accept all" or enabling "Analytics" in your Cookie settings.
> - **What We Collect (With Consent):** Page URLs visited, referring websites, campaign identifiers (`utm_source`, `utm_medium`, `utm_campaign`), and product milestone completions (account creation, API key generation, first tool activation).
> - **What We Never Collect:** We do not capture form inputs, keystrokes, personal passwords, or session replay video recordings. We do not store your IP address for tracking, and we do not track you across other websites.
> - **Do Not Track & Global Privacy Control:** If your browser sends a Do Not Track (`DNT: 1`) or Global Privacy Control signal, all analytics collection is automatically disabled.
> - **Changing Your Preferences:** You can inspect, modify, or revoke your analytics consent at any time via the "Cookie settings" link located in the platform footer.

---

## 8. Rollout & Rollback Strategy

1. **Feature Flag (`FEATURE_ANALYTICS`):**
   - Controlled via environment variable `FEATURE_ANALYTICS=false` by default.
   - Client loader and server emission wrappers immediately return early when the flag is false.
2. **Rollback Procedure:**
   - If any unexpected behavior occurs, set `FEATURE_ANALYTICS=false` in Vercel environment variables and trigger a redeploy.
   - The database schema additions (`UserAttribution`) are strictly additive and nullable; they do not need to be rolled back to restore operational stability.

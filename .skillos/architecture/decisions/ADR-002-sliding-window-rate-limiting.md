# ADR-002: Sliding-Window API Rate Limiting & Webhook Exemptions

**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Part 15 (REPAIR 10B / REPAIR 20)  

## Context
Exposing public API routes without rate limiting allows malicious actors or runaway automated agents to perform credential stuffing against NextAuth routes or exhaust model provider quotas. However, adding external dependencies like Redis/Upstash complicates self-hosted and local deployments. Furthermore, aggressively throttling IP addresses can break mission-critical third-party webhooks (Stripe billing, Inngest background workflow workers) and monitoring probes.

## Decision
1. Implement a zero-dependency, in-memory sliding window rate limiter in [`src/lib/rate-limit.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/src/lib/rate-limit.ts) with memory-safe LRU eviction (`MAX_TRACKED_KEYS = 10,000`) and 30-second TTL garbage collection.
2. Wire enforcement directly into the Next.js proxy middleware ([`src/proxy.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/src/proxy.ts)) covering all `/api/*` endpoints.
3. Apply tier-appropriate rate limits: 30 req/min for auth routes, 60 req/min for general API routes.
4. Return standard RFC headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After`.
5. Explicitly exempt cryptographically signed webhook receivers (`/api/inngest`, `/api/billing/webhook`) and health monitors (`/api/health`), relying instead on HMAC signature validation.

## Consequences
- The API perimeter is immediately protected against unconstrained consumption without requiring external infrastructure.
- Inngest background execution and Stripe subscription state transitions are never inadvertently dropped due to IP throttling.
- When scaling across multi-region serverless edge nodes, a distributed Redis adapter can be swapped behind the `checkRateLimit` interface without altering route code.

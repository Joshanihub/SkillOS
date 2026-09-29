# ADR-004: Sanitized Public Health Checks & Role-Aware Telemetry

**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Part 15 (REPAIR 7)  

## Context
Standard cloud load balancers and uptime monitoring probes require an unauthenticated `/api/health` endpoint to detect whether the application and database are operational. However, returning database table counts (`skillCount`, `memoryRecords`) on unauthenticated endpoints leaks internal inventory sizing, registry metrics, and usage scale to anonymous web scrapers and competitors.

## Decision
1. For anonymous/public callers: Return operational status without leaking database row counts:
   `{ status: "ok", database: "connected", timestamp: "..." }`.
2. For authenticated administrative sessions (`role: "admin"`): Return full telemetry metrics (`skillCount`, `skillsInRegistry`, `memoryRecords`).
3. For database connectivity check failures: Sanitize exceptions and return HTTP 503 with standardized RULE 7 error contract (`{ status: "degraded", database: "unavailable", error: "Database connectivity check failed", code: "DATABASE_UNAVAILABLE" }`), ensuring zero database connection strings, credentials, or SQLSTATE traces are exposed.

## Consequences
- Prevents external enumeration of SkillOS Labs Inc platform growth and database sizing.
- Preserves compatibility with standard cloud infrastructure health checks (Vercel, Render, AWS ALB).
- Protects credentials under database failover or configuration errors.

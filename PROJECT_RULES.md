# SkillOS Project Rules — Data Access & Environments

**Last Updated:** 2026-10-17  
**Status:** ACTIVE - These rules apply to every change, by any assistant or human

---

## Why These Rules Exist

The production Neon database free tier (5 GB transfer/month) was exhausted in 16 days. Root causes:

1. **No client-side request deduplication or caching**
2. **Polling every 30 seconds hitting database**  
3. **Direct `fetch()` calls in 40+ components with zero coordination**
4. **Development/test traffic potentially hitting production**

These rules prevent recurrence and establish a sustainable development workflow.

---

## 1. Local-First Development (MANDATORY)

### Rule
**All development, debugging, and testing use local Docker Postgres ONLY.**

### Implementation
- Start database: `make db-up`
- Run migrations: `make db-migrate`
- Seed data: `make db-seed`
- Connect: `postgresql://skillos:skillos_dev_password@localhost:5434/skillos_dev`

### Production Guard
The app **refuses to start** if:
- `NODE_ENV` is `development` or `test`  
- AND `DATABASE_URL` contains production Neon host

**File:** `platform/src/lib/production-guard.ts`

### Neon Branches Are NOT Dev Databases
They share the project's quota. Use Docker exclusively.

---

## 2. Promotion Path to Production

1. **Develop locally** against Docker Postgres
2. **Run checks:** `make typecheck lint test`
3. **Review diff** - For schema changes, review migration SQL
4. **Deploy code** to Vercel
5. **Apply migrations** to Neon **once, deliberately**:
   ```bash
   # Set production DATABASE_URL temporarily
   cd platform
   npx prisma migrate deploy
   ```
6. **Smoke test** with read-only requests (no load tests)

**While Neon is over quota:** Hold schema migrations. Develop locally.

---

## 3. Every Data Fetch Needs Justification

Before adding/changing any fetch, query, poll, or retry, state:

1. **Trigger:** What causes this request? (Verify trigger is stable)
2. **Freshness:** How stale can data be? Cache policy?
3. **Fanout:** How many requests does one user action cause?
4. **Bounds:** Maximum response size? Pagination?

### Request-Count Tests Required
Any change touching data fetching MUST include a test showing:
- Number of requests for the journey
- Before and after counts (for fixes)

---

## 4. Hard Limits

### Polling
- **Minimum interval:** 30 seconds (justified in writing)
- **No polling when tab hidden:** Check `document.visibilityState`
- **Prefer:** Manual refresh or server push over polling

### Retries
- **Bounded:** Max 3 attempts with exponential backoff + jitter
- **Honor `Retry-After`** header
- **Never retry:** Quota errors, circuit-breaker-open, permanent 4xx
- **No nested multiplication:** One retry policy, not per-layer

### Queries
- **No `SELECT *`** in API handlers
- **No unpaginated endpoints:** Hard page-size caps (e.g., 100)
- **Explicit projections:** Only fetch columns you need

### UI State vs Server State
- **Menu open/close, tab switches, modal toggles:** MUST NOT refetch server data
- **Returning to a page:** Reuse fresh cache, don't refetch

### Public-Shared Data
- **Skill registry (if public):** Static generation, ISR, or CDN cache
- **Goal:** Zero database queries per visitor for public content

---

## 5. Vercel Storage & Resource Limits (< 2 GB Ceiling)

### Hard Quota Ceiling
- **Functions Storage target:** MUST remain below **2.0 GB** (hard ceiling on Vercel's 10 GB quota).
- **Measurement:** Vercel calculates Functions Storage as a **30-day cumulative rolling daily maximum** across all retained deployments.

### Bundle Budget & Pruning Rules
- **Serverless bundles:** Pruned via `outputFileTracingExcludes` in `platform/next.config.ts`.
- **Never bundle:** Dev tools, Prisma CLI engines, multi-OS WASMs (`mysql`, `sqlite`, `postgresql`), Playwright, TypeScript, ESLint, or test fixtures.
- **Scope assets:** `registry/` assets are scoped exclusively to `/skills/[slug]`, `/studio`, and `/api/skills` routes. Never trace assets with global wildcards into all endpoints.

### Deployment Retention Policy
- **Maximum 2 production deployments:** The current active production build + 1 immediate rollback backup.
- **All old superseded builds & previews:** Must be purged periodically using `pwsh -File scripts/vercel-cleanup.ps1`.
- **Zero dangling previews:** Preview deployments are deleted immediately once verified.

---

## 6. Failure Must Be Friendly and Safe

### When database is unreachable/slow/over-quota:

**User sees:**
- Clear message: "SkillOS is temporarily unable to load your data. Please try again shortly."
- Manual "Try again" button with cooldown
- **Never:** Blank page, crash, infinite spinner

**API returns:**
```json
{
  "error": {
    "code": "DB_UNREACHABLE",
    "message": "Service temporarily unavailable",
    "retryable": true,
    "retryAfterSeconds": 60,
    "requestId": "uuid"
  }
}
```

**Server logs:** Full details with `requestId` (no user-facing stack traces)

**Circuit breaker:** Fails fast when database is down, doesn't hammer it

---

## 6. Security and Data Safety

### Never Commit/Log
- Secrets, tokens, connection strings
- User data, emails, PII
- Stack traces or internal paths in user-facing errors

### Cache Keys
- Include user ID and authorization scope
- Clear caches on sign-out and permission changes

### Production Operations
- **Never run destructive operations** without explicit owner approval
- **Never load test production**

---

## 7. Evidence Over Claims

### Status Reporting
Use these tags exclusively:

- **Verified** - Ran and observed the result
- **Implemented** - Code written but not executed
- **Unverified** - Suspected but needs measurement  
- **Blocked** - Cannot proceed without external action
- **False Positive** - Appeared broken but is correct

### "It compiles" ≠ "Verified"
Report test results you actually observed.

### Measurements
Separate **measured** vs. **estimated** numbers.

Example:
- ❌ "This will handle 1 billion requests"
- ✅ "Local overload test: 386 req/s at p99 < 50ms, 95% cache hit, Docker Postgres on M1 Mac"

---

## 8. Workflow Commands

### Database
```bash
make db-up          # Start Docker Postgres
make db-down        # Stop database
make db-reset       # Reset (deletes all data)
make db-migrate     # Apply migrations
make db-seed        # Seed test data
make db-shell       # Open psql
make db-status      # Check connection
```

### Development
```bash
make install        # Install dependencies
make dev            # Start dev server (starts DB too)
make build          # Build platform
make test           # Run tests
make lint           # Run linter
make typecheck      # TypeScript checks
```

### Safety
```bash
make check-env      # Verify .env.local is safe
```

---

## 9. Common Mistakes to Avoid

### ❌ DON'T
- Point `DATABASE_URL` at production Neon in development
- Use Neon branches as dev databases (they share quota)
- Add polling without justification
- Implement retry in multiple layers
- Fetch in `useEffect` without abort controller
- Return `SELECT *` from API routes
- Show stack traces to users
- Auto-retry quota/breaker-open errors
- Claim "1 billion requests" without testing

### ✅ DO
- Use Docker Postgres for all development
- Add request-count tests for data fetching changes
- Set cache policies per resource
- Bound all responses (pagination, projections)
- Use circuit breaker for database access
- Show friendly errors with manual retry
- Report measured vs estimated separately
- Test locally before deploying

---

## 10. Files Modified for This System

- `docker-compose.yml` - Postgres 18 container
- `Makefile` - Development commands
- `platform/.env.local.example` - Safe environment template
- `platform/src/lib/production-guard.ts` - Startup guard
- `platform/src/lib/prisma.ts` - Guard import added
- `PROJECT_RULES.md` - This file

---

## Next Steps (From Network Efficiency Audit)

### Phase 0 - Foundation ✅ COMPLETE
- [x] Docker Postgres setup
- [x] Production guard
- [x] Local development workflow
- [x] Environment template

### Phase 1 - Graceful Degradation (Next)
- [ ] Circuit breaker around database client
- [ ] Standard error envelope  
- [ ] User-friendly error messages
- [ ] Service status banner
- [ ] Manual retry buttons

### Phase 2 - Standard Client (After Phase 1)
- [ ] Choose library (TanStack Query recommended)
- [ ] Create query key factories
- [ ] Migrate fetch() calls systematically
- [ ] Add deduplication and caching

### Phase 3 - Optimize (After Phase 2)
- [ ] Query optimization (projections, pagination)
- [ ] HTTP caching headers
- [ ] Static generation for public content
- [ ] Connection pooling verification

---

## Questions?

See `docs/engineering/network-efficiency-audit.md` for the full analysis.

**Remember:** The goal is sustainable development that respects database quotas and provides a reliable user experience even under failure.

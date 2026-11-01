# SkillOS — Database Monitoring, Alerting & Quota Protection Guide (Phase 7)

**Document Reference:** `docs/DATABASE_MONITORING_AND_ALERTING.md`  
**Classification:** Site Reliability Engineering, Observability & Quota Alerting  
**Date:** 2026-11-01  
**Status:** IMPLEMENTED  

---

## 1. Monitoring & Observability Architecture

The SkillOS database observability architecture provides early detection of transfer spikes, connection leaks, and query latency degradation.

```mermaid
graph TD
    subgraph Observability Sources
        NeonAPI[Neon Project API / Usage Metrics]
        NextHealth[/api/health & /api/health/db]
        ReplicaStats[Embedded Catalog Replica Telemetry]
        CBState[Circuit Breaker Telemetry]
    end

    subgraph Threshold & Alert Engine
        T50[50% Usage - Informational Log]
        T65[65% Usage - Warning Alert]
        T75[75% Usage - Action Required Alert]
        T85[85% Usage - Critical SRE Page]
        T95[95% Usage - Failsafe Replica Mode]
    end

    subgraph Notification & Action Handlers
        Slack[Platform Slack / Discord Alert Channel]
        Email[SRE On-Call Pager / Resend]
        Degrade[Graceful Embedded Fallback Activation]
    end

    NeonAPI --> T50 & T65 & T75 & T85 & T95
    T50 --> Slack
    T65 --> Slack
    T75 --> Slack & Email
    T85 --> Slack & Email & Pager
    T95 --> Degrade
```

---

## 2. Multi-Tiered Quota Alert Thresholds

| Threshold | Severity | Automated Action | Operational Response Protocol |
| :--- | :--- | :--- | :--- |
| **50% of Quota** | `INFO` | Emits structured log to log drain; weekly quota summary | Review query volume trend; confirm local dev is not leaking. |
| **65% of Quota** | `WARNING` | Slack alert to `#alerts-infra`; records baseline | Verify `embedded-catalog-replica` cache hit rate is >95%. |
| **75% of Quota** | `ELEVATED` | High-priority Slack notification; email Platform Owner | Audit top 5 egress API routes; inspect Inngest background sync frequency. |
| **85% of Quota** | `CRITICAL` | SRE notification; enables aggressive edge CDN caching | Disable non-essential background scrapers; verify PgBouncer pool health. |
| **95% of Quota** | `EMERGENCY` | Trips circuit breaker to static embedded replica mode | Shifts all catalog & read queries to zero-network memory mode; prevents Neon hard drop. |

---

## 3. Dedicated Health Check Endpoints

### 3.1 Platform Health (`/api/health`)
- **Path**: `platform/src/app/api/health/route.ts`
- **Output**: Returns JSON with system status, uptime, node environment, and circuit breaker status:
  ```json
  {
    "status": "healthy",
    "timestamp": "2026-11-01T15:00:00.000Z",
    "circuitBreaker": {
      "state": "CLOSED",
      "failureCount": 0
    },
    "replica": {
      "activeSkills": 54,
      "cacheHits": 1420,
      "dataSource": "embedded-replica"
    }
  }
  ```

### 3.2 Database Probe (`/api/health/db`)
- **Path**: `platform/src/app/api/health/db/route.ts`
- **Output**: Executes a lightweight `SELECT 1` through the circuit breaker:
  - If database answers in `< 100ms`: Returns HTTP 200 with connection latency.
  - If database fails or is over quota: Returns HTTP 503 with classification code (`DB_QUOTA_EXCEEDED` / `DB_UNREACHABLE`).

---

## 4. Runbook for On-Call Engineer: Triaging Quota Alerts

If an alert fires at **75%** or higher:
1. **Check Dashboard Telemetry**:
   - Access Neon Console > **SkillOS Project** > **Operations** > **Data Transfer**.
   - Note the current egress rate (GB / hour).
2. **Inspect Circuit Breaker State**:
   - Query `/api/health`. If state is `OPEN` or `HALF_OPEN`, note `lastError`.
3. **Verify Dev Isolation**:
   - Confirm no test suites or CI workflows are running against production Neon credentials.
   - Run `npm test` locally to verify `production-guard.ts` intercepts and blocks unauthorized connections.
4. **Scale Ingress/Egress Caching**:
   - Ensure edge caching headers are active across all public read endpoints (`stale-while-revalidate=86400`).

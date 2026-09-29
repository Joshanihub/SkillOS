# Webhook Secret Rotation Runbook

> **Applies to**: `STRIPE_WEBHOOK_SECRET` and `PAYSTACK_WEBHOOK_SECRET`
> **Risk classification**: High — incorrectly executed rotation can cause a temporary gap in event delivery or
> allow replay attacks if the old secret is not revoked promptly.

---

## Background

Both Stripe and Paystack use HMAC-signed webhook payloads. SkillOS Labs Inc verifies the
signature before processing any event. If the secret is compromised or you need to
rotate it as part of a scheduled security cycle, follow this procedure exactly.

---

## Stripe Webhook Secret Rotation

### 1. Pre-flight checks

```bash
# Confirm the current endpoint in Stripe dashboard
# Dashboard → Developers → Webhooks → [your endpoint]
# Note the Endpoint ID (e.g., we_...) for use in step 4.
```

### 2. Add a second (new) webhook signing secret

Stripe supports **multiple signing secrets** per endpoint during rotation, which
eliminates the gap in event delivery.

1. Go to **Stripe Dashboard → Developers → Webhooks → [endpoint]**.
2. Click **"Roll secret"** (or via API):
   ```bash
   stripe webhook_endpoints update we_XXXX --add-metadata="rotation=in_progress"
   ```
   Stripe will display the **new secret** exactly once. Copy it immediately.

### 3. Deploy the new secret

1. Set `STRIPE_WEBHOOK_SECRET=whsec_NEW_SECRET` in your environment (Railway,
   Vercel, etc.) **without removing the old one yet**.
2. Deploy.
3. Verify delivery: send a test event from the Stripe dashboard and confirm the
   SkillOS Labs Inc server logs show `[Webhook] received` without a signature error.

### 4. Revoke the old secret

Once delivery is confirmed (allow at least **5 minutes** for Stripe retries in
flight to complete):

```bash
# Remove old secret from your environment provider.
# In Railway: update the variable, redeploy.
```

### 5. Verify

```bash
# Tail the platform logs for any stripe-signature errors in the next 30 minutes.
# Stripe retries failed events for up to 3 days, so check dashboard for any
# "Failed" events that need manual replay.
```

---

## Paystack Webhook Secret Rotation

Paystack does **not** support multiple active secrets simultaneously, so there is
an inherent brief window during rotation. Minimize it by following the steps below
in order and moving quickly between steps 2 and 3.

### 1. Pre-flight checks

```bash
# Confirm the current IP whitelist and secret in Paystack dashboard:
# Dashboard → Settings → API Keys & Webhooks
```

### 2. Generate a new secret

Paystack secrets are set by you (unlike Stripe, which generates them). Choose a
cryptographically random string:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Rotate atomically (minimize gap)

Perform steps a–c as fast as possible:

a. Set `PAYSTACK_WEBHOOK_SECRET=NEW_SECRET` in your environment.
b. Trigger an immediate redeployment.
c. Update the secret in the Paystack dashboard.

> **Gap window**: The time between step a (deploy start) and step c (Paystack
> dashboard save) is when events signed with the old secret will be rejected.
> Paystack does **not** retry rejected webhooks automatically — check the
> Paystack dashboard for any events that arrived during the gap and replay them
> manually if needed.

### 4. Verify

```bash
# Trigger a test payment in Paystack sandbox and confirm the platform logs show
# successful processing (no "Invalid signature" errors).
```

---

## Post-rotation Checklist

| Task | Done? |
|------|-------|
| New secret deployed to production environment | ☐ |
| Old secret removed from all environment configs | ☐ |
| Test event delivered and processed successfully | ☐ |
| No `INVALID_SIGNATURE` errors in logs for 30 minutes | ☐ |
| Any events that arrived during gap replayed from dashboard | ☐ |
| Secret rotation recorded in ops audit log | ☐ |

---

## Related

- [`src/app/api/billing/webhook/route.ts`](../platform/src/app/api/billing/webhook/route.ts) — Stripe handler
- [`src/app/api/paystack/webhook/route.ts`](../platform/src/app/api/paystack/webhook/route.ts) — Paystack handler
- [`src/lib/redis-client.ts`](../platform/src/lib/redis-client.ts) — `redisSetNx` used for webhook idempotency
- Stripe docs: https://stripe.com/docs/webhooks/signatures#rotating-signatures

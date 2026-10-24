# Paystack USD Billing Runbook

## Approved public pricing

| Plan | Monthly | Annual | Annual saving |
| --- | ---: | ---: | ---: |
| Pro | USD 19 | USD 190 | Two months free (17%) |
| Team | USD 79 | USD 790 | Two months free (17%) |

Amounts sent to Paystack use minor currency units: `1900`, `19000`, `7900`,
and `79000` respectively. The displayed price, configured amount, and Paystack
plan amount must agree before enabling checkout.

## Test-mode status

The local `.env.local` contains test-domain plans only. Test and live Paystack
plans are separate resources; never copy a `PLN_...` code from test mode into a
live deployment.

Before a test checkout:

1. Run the local platform at `http://localhost:3000`.
2. Sign in with an account that has a verified email address.
3. Open `/dashboard/subscription`, select Pro or Team and a billing interval,
   then complete or cancel the provider-hosted test checkout.
4. Confirm the callback contains `paystack_reference` and that SkillOS Labs Inc verifies
   the transaction before changing the plan.

The localhost webhook URL cannot receive Paystack-originated events. Callback
verification exercises settlement locally; use a public HTTPS deployment to
test the webhook path.

## Production cutover

1. Complete Paystack live-account activation and confirm USD and the intended
   recurring payment channels are enabled for the live integration.
2. Create four **live** plans with the approved names, USD amounts, and
   intervals: `monthly`, `annually`, `monthly`, `annually`.
3. In the production secret manager, set:

   ```env
   PAYSTACK_BILLING_ENABLED=true
   PAYSTACK_SECRET_KEY=sk_live_...
   PAYSTACK_CURRENCY=USD
   PAYSTACK_CALLBACK_URL=https://founderskillos.xyz/dashboard/subscription
   PAYSTACK_WEBHOOK_URL=https://founderskillos.xyz/api/billing/paystack/webhook
   PAYSTACK_PLAN_PRO_MONTHLY=PLN_live_...
   PAYSTACK_AMOUNT_PRO_MONTHLY=1900
   PAYSTACK_PLAN_PRO_ANNUAL=PLN_live_...
   PAYSTACK_AMOUNT_PRO_ANNUAL=19000
   PAYSTACK_PLAN_TEAM_MONTHLY=PLN_live_...
   PAYSTACK_AMOUNT_TEAM_MONTHLY=7900
   PAYSTACK_PLAN_TEAM_ANNUAL=PLN_live_...
   PAYSTACK_AMOUNT_TEAM_ANNUAL=79000
   ```

4. Add the exact webhook URL in the Paystack live dashboard. SkillOS Labs Inc validates
   Paystack's raw-body HMAC with the integration secret; there is no separate
   webhook secret.
5. Redeploy, run one live checkout with a real customer account, and confirm
   the server-side verification changes the subscription only after amount,
   currency, reference, and owner all match the local payment attempt.
6. Record the result in the verification ledger. If any check fails, set
   `PAYSTACK_BILLING_ENABLED=false` and redeploy before investigation.

## Operational limits

- Paystack subscription behavior and supported recurring payment channels are
  provider- and market-dependent. Confirm them for the live Kenyan integration
  before advertising recurring card billing.
- Paystack recurring subscriptions use the provider-owned management flow. The
  dashboard and `/api/billing/paystack/manage` return an owner-scoped hosted
  management link only when the local subscription is an active recurring
  Paystack subscription (`SUB_...`). SkillOS does not store payment credentials
  or claim that a payment method changed before Paystack confirms it.
- Paystack pause/resume and per-subscription tier migration remain unavailable
  in the local API because the provider-side operation and webhook confirmation
  are not yet verified. The UI reports that boundary and does not mutate local
  subscription state as if the provider had changed it.

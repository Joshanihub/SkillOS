# Deploying SkillOS Labs Inc

This guide covers deploying the SkillOS Labs Inc Platform to production.

## Prerequisites

1. A GitHub account
2. A [Vercel](https://vercel.com) account (for hosting)
3. A [Neon](https://neon.tech) account (for Serverless PostgreSQL)
4. A [Stripe](https://stripe.com) and/or [Paystack](https://paystack.com) account (for billing)
5. A [Resend](https://resend.com) account (for emails)

Use [`platform/.env.example`](../platform/.env.example) as the complete environment-variable reference. This guide calls out deployment-critical values and provider-specific setup.

## 1. Database Setup

SkillOS Labs Inc uses SQLite in development but requires PostgreSQL in production (Vercel serverless functions cannot write to a local SQLite file). SkillOS platform database is exclusively **Neon Serverless PostgreSQL**. (Supabase is supported strictly as a customer tool connector, not the platform database).

1. Create a new PostgreSQL database in [Neon](https://neon.tech).
2. Configure both connection strings: `DATABASE_URL` for pooled application queries and `DIRECT_URL` for migrations. The Prisma schema already targets PostgreSQL; do not change the provider during deployment.
3. Apply reviewed migrations to production:
   ```bash
   cd platform
   npx prisma migrate deploy
   ```
4. Seed base memories and workflow templates. Investor demo users/records are
   skipped by default and always skipped when `NODE_ENV=production`:
   ```bash
   DATABASE_URL="your-postgres-url" npx prisma db seed
   ```
   Never enable `SEED_DEMO_DATA` against a production database.

## 2. Vercel Deployment

1. Go to Vercel and import your SkillOS Labs Inc GitHub repository.
2. Set the **Framework Preset** to Next.js.
3. Set the **Root Directory** to `platform`.
4. Configure the following Environment Variables:

### Authentication (NextAuth)

```env
AUTH_SECRET=generate_a_random_secret_with_openssl_rand_base64_32
NEXTAUTH_URL=https://your-domain.com
GITHUB_ID=your_github_oauth_app_id
GITHUB_SECRET=your_github_oauth_app_secret
```

### Database

```env
DATABASE_URL=your_postgres_connection_string
```

### Billing (Stripe, optional)

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
BILLING_ENABLED=false

# Product Price IDs
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_ANNUAL=price_...
STRIPE_PRICE_TEAM_MONTHLY=price_...
STRIPE_PRICE_TEAM_ANNUAL=price_...
```

### Billing (Paystack USD, optional)

Use one billing provider per deployed environment. Paystack values must match
the plan amounts configured in its dashboard exactly; amounts are integer minor
currency units.

```env
PAYSTACK_BILLING_ENABLED=true
PAYSTACK_SECRET_KEY=sk_live_...
PAYSTACK_CURRENCY=USD
PAYSTACK_CALLBACK_URL=https://your-domain.com/dashboard/subscription
PAYSTACK_WEBHOOK_URL=https://your-domain.com/api/billing/paystack/webhook
PAYSTACK_PLAN_PRO_MONTHLY=PLN_...
PAYSTACK_AMOUNT_PRO_MONTHLY=1900
PAYSTACK_PLAN_PRO_ANNUAL=PLN_...
PAYSTACK_AMOUNT_PRO_ANNUAL=19000
PAYSTACK_PLAN_TEAM_MONTHLY=PLN_...
PAYSTACK_AMOUNT_TEAM_MONTHLY=7900
PAYSTACK_PLAN_TEAM_ANNUAL=PLN_...
PAYSTACK_AMOUNT_TEAM_ANNUAL=79000
```

### Email (Resend)

```env
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=noreply@your-domain.com
SALES_INBOX_EMAIL=sales@your-domain.com
```

### Misc

```env
NEXT_PUBLIC_URL=https://your-domain.com
ADMIN_GITHUB_HANDLES=your-github-login
```

Set `BILLING_ENABLED=true` only after the Stripe secret, webhook secret, and
required price IDs are configured and webhook delivery has been verified.

5. Click **Deploy**.

## 3. Stripe Webhook Configuration

Once deployed to Vercel:

1. Go to the Stripe Dashboard → Developers → Webhooks.
2. Click **Add an endpoint**.
3. Set the Endpoint URL to: `https://your-domain.com/api/billing/webhook`
4. Select the following events to listen to:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
5. Save the endpoint and copy the **Signing Secret**.
6. Go back to Vercel and update the `STRIPE_WEBHOOK_SECRET` environment variable with this signing secret.
7. Redeploy the Vercel project to apply the new variable.

## 4. Local Webhook Testing

If you are developing locally and need to test Stripe webhooks:

1. Install the [Stripe CLI](https://stripe.com/docs/stripe-cli).
2. Login to the CLI: `stripe login`
3. Forward webhooks to your local dev server:
   ```bash
   stripe listen --forward-to localhost:3000/api/billing/webhook
   ```
4. Copy the webhook secret printed in the console and put it in your `.env.local`.
5. Trigger a test event in another terminal:
   ```bash
   stripe trigger checkout.session.completed
   ```

For Paystack, use a public HTTPS preview or tunnel for webhook delivery. A
localhost URL can support the browser callback but cannot receive Paystack's
server-to-server webhook. See [PAYSTACK-BILLING-RUNBOOK.md](PAYSTACK-BILLING-RUNBOOK.md)
for the verification and rollback procedure.

## 5. Domain Verification

For emails to send successfully, you must verify your domain in Resend:

1. Go to Resend → Domains.
2. Add your domain.
3. Add the provided DNS records to your domain registrar (Vercel, Cloudflare, Namecheap, etc.).
4. Once verified, `RESEND_FROM_EMAIL` can be used securely.

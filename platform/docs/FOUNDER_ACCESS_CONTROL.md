# Founder ownership and subscription access controls

Status: IMPLEMENTED — NOT VERIFIED IN PRODUCTION
Owner: SkillOS platform maintainers
Version: 1.0
Reviewed: 2026-10-19

## Authorization model

`User.role` remains the operational `user` / `admin` role. Founder ownership is stored separately in the singleton `platform_ownership` table. The fixed `primary` row is the only ownership record allowed by the migration constraint. Enterprise workspace roles remain scoped to their organization and do not confer platform ownership.

The only repository bootstrap for ownership is `npm run db:assign-platform-owner`. Run it only after applying the migration to the intended authoritative database and verifying the existing canonical user ID and linked GitHub provider subject ID. Supply those identifiers in `PLATFORM_OWNER_USER_ID` and `PLATFORM_OWNER_GITHUB_ID`; do not use an email address or profile display name as proof. The script refuses a mismatched or unlinked provider subject and refuses to replace a different owner. It does not change the user's role, subscription, OAuth linkage, or associated resources.

Founder Console customer search, access grants, revocation, user listing, role assignment, and platform audit views require the owner capability server-side. Ordinary administrators keep operational admin pages, but cannot change roles, inspect cross-customer subscription details, create/revoke customer grants, or access the owner cockpit and privileged platform audit APIs. Owner assignment has no public API.

## Billing and access

`Subscription` remains the purchased, provider-owned record. Verified billing provider events and existing customer billing flows remain responsible for charges, invoices, renewal and provider status. Manual subscription edit endpoints return `410 BILLING_STATE_IMMUTABLE_HERE`.

`AccessOverride` stores a time-bounded `manual_extension` or individual `customer_offer`, with plan, dates, reason, creator, optional customer text and internal note, and revocation data. The override does not write payment or invoice records. Scheduled grants take effect at their start time and stop affecting access at their end time; revoked grants stop immediately after API-key cache invalidation. Overlapping active or scheduled grants are rejected transactionally. Effective plan resolution is shared by Auth.js sessions, API-key checks, OAuth token issuance/refresh, and MCP caller resolution. Roles do not grant paid plan access.

The current implementation does not issue monetary discounts, create group offers, or charge/renew through Paystack or Stripe. For a real provider renewal, the customer must complete the existing provider flow and the application must receive its verified provider event. The Founder Console action is an access extension only.

## Apply and verify

1. Apply `prisma/migrations/20261019010000_founder_access_overrides/migration.sql` to the authoritative PostgreSQL database after the production migration checkpoint and backup/rollback review. This migration adds tables and constraints only; it does not rewrite users or subscriptions.
2. Verify the target user ID and linked GitHub subject ID from trusted OAuth account records, then set `PLATFORM_OWNER_USER_ID` and `PLATFORM_OWNER_GITHUB_ID` in the operator environment and run `npm run db:assign-platform-owner` once.
3. Sign in through the existing Auth.js session and verify `/dashboard/profile` shows Founder / Platform Owner. Verify Google/GitHub linkage separately through the `Account` rows; this bootstrap neither links nor merges providers.
4. Verify `/admin/founder/subscriptions`, `GET/POST /api/founder/subscriptions`, and `DELETE /api/founder/subscriptions/:overrideId` as owner, ordinary admin, and regular user. Confirm a grant changes effective access only inside its date window and that `Subscription`, invoice, and payment-attempt records remain unchanged.
5. Confirm verified provider webhooks still own renewal state, and ordinary users cannot mutate roles or access grants.

Rollback: stop using the Founder Console and revoke active access overrides through the audited endpoint. Reverting application code is safe after the additive migration; do not drop the new tables until retained audit and grant history has been reviewed and exported under the production data-change checkpoint.

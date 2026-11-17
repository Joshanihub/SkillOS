/**
 * Updates V2 feature flag.
 * Server-evaluated only — never use NEXT_PUBLIC_ for this, as that would
 * bake the flag value into the client bundle at build time and require a
 * redeploy to toggle.
 *
 * Usage:
 *   if (isUpdatesV2Enabled()) { ... use new newness logic ... }
 *   else { ... use legacy isItemNew(null, ...) behaviour ... }
 */
export function isUpdatesV2Enabled(): boolean {
  return process.env.FEATURE_UPDATES_V2 === 'true';
}


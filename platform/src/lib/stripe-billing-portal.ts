import type Stripe from "stripe";

export interface StripePortalOriginConfig {
  publicUrl?: string;
  vercelUrl?: string;
  environment?: string;
  requestOrigin?: string;
}

function parseTrustedOrigin(value: string, allowLocalHttp: boolean): URL | null {
  try {
    const parsed = new URL(value);
    const localHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]";
    if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") return null;
    if (parsed.protocol !== "https:" && !(allowLocalHttp && localHost && parsed.protocol === "http:")) return null;
    if (!localHost && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Use an operator-configured origin (or Vercel's deployment host) for Stripe's
 * return URL. In local development only, accept a loopback request origin.
 */
export function getStripePortalReturnUrl(config: StripePortalOriginConfig): string | null {
  const isDevelopment = config.environment !== "production";
  let origin: URL | null = null;

  if (config.publicUrl) {
    origin = parseTrustedOrigin(config.publicUrl, isDevelopment);
  } else if (config.vercelUrl) {
    origin = parseTrustedOrigin(`https://${config.vercelUrl}`, false);
  } else if (isDevelopment && config.requestOrigin) {
    origin = parseTrustedOrigin(config.requestOrigin, true);
  }

  return origin ? new URL("/dashboard/subscription", origin).toString() : null;
}

export function isStripeBillingPortalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "billing.stripe.com";
  } catch {
    return false;
  }
}

/** Create and validate the short-lived provider handoff URL. */
export async function createStripeBillingPortalUrl(
  stripe: Stripe,
  customerId: string,
  returnUrl: string,
): Promise<string> {
  const portalSession = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });

  if (typeof portalSession.url !== "string" || !isStripeBillingPortalUrl(portalSession.url)) {
    throw new Error("Stripe returned an invalid billing portal URL.");
  }
  return portalSession.url;
}

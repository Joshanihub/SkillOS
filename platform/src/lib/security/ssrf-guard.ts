/**
 * platform/src/lib/security/ssrf-guard.ts
 *
 * SSRF (Server-Side Request Forgery) and Protocol Protection.
 * Validates URLs before server-side fetching, crawling, or queuing for ingestion.
 *
 * Blocks:
 * - Non-HTTP/HTTPS protocols (file:, ftp:, gopher:, data:, javascript:, etc.)
 * - Loopback addresses (localhost, 127.0.0.0/8, ::1)
 * - Link-local / Cloud instance metadata (169.254.0.0/16, metadata.google.internal, instance-data)
 * - Private RFC 1918 subnets (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
 * - IPv6 Unique Local / Link-Local (fc00::/7, fe80::/10)
 * - Prohibited internal infrastructure ports (SSH, Docker, Redis, DBs)
 */

export interface UrlSafetyCheckResult {
  safe: boolean;
  reason?: string;
  normalizedUrl?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "instance-data",
  "metadata.nic.internal",
]);

// Internal infrastructure ports commonly targeted in SSRF attacks
const BLOCKED_PORTS = new Set([
  22,    // SSH
  23,    // Telnet
  25,    // SMTP
  111,   // RPCBIND
  2375,  // Docker daemon (unencrypted)
  2376,  // Docker daemon (TLS)
  3306,  // MySQL
  5432,  // PostgreSQL
  6379,  // Redis
  11211, // Memcached
  27017, // MongoDB
  28017, // MongoDB web
]);

/**
 * Checks if an IPv4 address is in a private, loopback, or link-local range.
 */
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return false;
  }

  const [a, b] = parts;

  // 0.0.0.0/8 — Current network
  if (a === 0) return true;

  // 127.0.0.0/8 — Loopback
  if (a === 127) return true;

  // 10.0.0.0/8 — Private network
  if (a === 10) return true;

  // 172.16.0.0/12 — Private network (172.16.0.0 - 172.31.255.255)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16 — Private network
  if (a === 192 && b === 168) return true;

  // 169.254.0.0/16 — Link-local & cloud instance metadata (AWS, GCP, Azure)
  if (a === 169 && b === 254) return true;

  // 100.64.0.0/10 — Carrier-grade NAT
  if (a === 100 && b >= 64 && b <= 127) return true;

  return false;
}

/**
 * Checks if an IPv6 address is loopback, unique local, or link-local.
 */
function isPrivateIPv6(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "");

  // ::1 loopback or :: unspecified
  if (clean === "::1" || clean === "::" || clean.startsWith("::ffff:127.")) {
    return true;
  }

  // IPv6 mapped IPv4 (e.g. ::ffff:192.168.1.1)
  if (clean.startsWith("::ffff:")) {
    const ipv4 = clean.slice(7);
    return isPrivateIPv4(ipv4);
  }

  // fe80::/10 — Link-local
  if (/^fe[89ab]/i.test(clean)) return true;

  // fc00::/7 — Unique local addresses (ULA)
  if (/^f[cd]/i.test(clean)) return true;

  return false;
}

/**
 * Validates a URL to guarantee it points to a public, external resource.
 * Rejects intranet, loopback, cloud metadata, and dangerous port references.
 */
export function validateUrlSafety(inputUrl: string): UrlSafetyCheckResult {
  if (!inputUrl || typeof inputUrl !== "string") {
    return { safe: false, reason: "URL must be a non-empty string." };
  }

  let parsed: URL;
  try {
    parsed = new URL(inputUrl);
  } catch {
    return { safe: false, reason: "Malformed URL syntax." };
  }

  // Protocol check: only http and https permitted
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      safe: false,
      reason: `Unsupported protocol "${parsed.protocol}". Only HTTP and HTTPS are permitted.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase().trim();

  // Empty or invalid host
  if (!hostname) {
    return { safe: false, reason: "URL contains an empty host." };
  }

  // Block known internal hostnames
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".internal") || hostname.endsWith(".local")) {
    return {
      safe: false,
      reason: `Access to internal host "${hostname}" is prohibited.`,
    };
  }

  // Port check
  if (parsed.port) {
    const portNum = parseInt(parsed.port, 10);
    if (BLOCKED_PORTS.has(portNum)) {
      return {
        safe: false,
        reason: `Access to port ${portNum} is restricted for security.`,
      };
    }
  }

  // IP address checks
  // 1. Raw IPv4
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    if (isPrivateIPv4(hostname)) {
      return {
        safe: false,
        reason: `Access to private or link-local IP "${hostname}" is prohibited.`,
      };
    }
  }

  // 2. IPv6 (enclosed in brackets in standard URL syntax)
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    const ipv6 = hostname.slice(1, -1);
    if (isPrivateIPv6(ipv6)) {
      return {
        safe: false,
        reason: `Access to private IPv6 address "${hostname}" is prohibited.`,
      };
    }
  }

  // Decimal / octal / hex encoded IP bypasses (e.g. http://2130706433 or http://0x7f000001)
  if (/^0x[0-9a-f]+$/i.test(hostname) || /^\d+$/.test(hostname)) {
    return {
      safe: false,
      reason: "Numeric-encoded IP addresses are prohibited.",
    };
  }

  return { safe: true, normalizedUrl: parsed.href };
}

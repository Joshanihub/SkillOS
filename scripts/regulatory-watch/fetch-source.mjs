#!/usr/bin/env node
/**
 * scripts/regulatory-watch/fetch-source.mjs
 *
 * Concierge prototype helper for Bet B (East African Regulatory Watch).
 * Fetches a public HTTPS source, blocks private/loopback SSRF targets,
 * computes SHA-256 + fetched_at, and writes a snapshot outside the repo
 * to C:\Dev\SkillOS-scratch\regulatory-watch\.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SCRATCH_DIR = process.env.SKILLOS_REG_WATCH_DIR || "C:\\Dev\\SkillOS-scratch\\regulatory-watch";

function isPrivateOrLoopbackHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0") return true;
  if (h.startsWith("10.") || h.startsWith("192.168.") || h.startsWith("169.254.")) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

async function main() {
  const [sourceId, rawUrl] = process.argv.slice(2);
  if (!sourceId || !rawUrl || sourceId === "--help" || sourceId === "-h") {
    console.log("Usage: node scripts/regulatory-watch/fetch-source.mjs <source-id> <https-url>");
    process.exit(sourceId === "--help" || sourceId === "-h" ? 0 : 1);
  }

  if (!/^[a-z0-9-]+$/i.test(sourceId)) {
    console.error("Error: <source-id> must match /^[a-z0-9-]+$/i");
    process.exit(1);
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    console.error("Error: invalid URL");
    process.exit(1);
  }

  if (parsed.protocol !== "https:") {
    console.error("Error: only https:// URLs are permitted");
    process.exit(1);
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    console.error(`Error: refused private/loopback host '${parsed.hostname}'`);
    process.exit(1);
  }

  const res = await fetch(parsed.toString(), {
    headers: { "User-Agent": "SkillOS-RegulatoryWatch-Research/0.1" },
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });

  if (res.status >= 300 && res.status < 400) {
    console.error(`Error: redirect (${res.status}) to ${res.headers.get("location") || "unknown"} — verify target URL manually.`);
    process.exit(1);
  }

  if (!res.ok) {
    console.error(`Error: HTTP ${res.status} ${res.statusText}`);
    process.exit(1);
  }

  const body = await res.text();
  const fetchedAt = new Date().toISOString();
  const sha256 = crypto.createHash("sha256").update(body, "utf8").digest("hex");

  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
  const dateSlug = fetchedAt.slice(0, 10);
  const receipt = {
    sourceId,
    sourceUrl: parsed.toString(),
    fetchedAt,
    sha256,
    bytes: Buffer.byteLength(body, "utf8"),
    disclaimer: "Information with sources and dates, not legal or tax advice.",
  };

  const receiptPath = path.join(SCRATCH_DIR, `${dateSlug}-${sourceId}.receipt.json`);
  const bodyPath = path.join(SCRATCH_DIR, `${dateSlug}-${sourceId}.raw.txt`);

  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), "utf8");
  fs.writeFileSync(bodyPath, body, "utf8");

  console.log(JSON.stringify({ ...receipt, receiptPath, bodyPath }, null, 2));
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});

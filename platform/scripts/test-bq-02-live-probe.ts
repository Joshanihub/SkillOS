import { probeDatabaseConnection } from "../src/lib/db-probe";

async function main() {
  console.log("=== BQ-02 Live Database Connectivity Probe Verification ===");

  const realNeonUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!realNeonUrl) {
    console.error("FAIL: DATABASE_URL or DIRECT_URL not set in environment.");
    process.exit(1);
  }

  // 1. Test Live Success against Neon (serverless postgres in Singapore)
  console.log("\n[TEST 1] Live valid connection to Neon database (5000ms max timeout)...");
  const t1Start = Date.now();
  const res1 = await probeDatabaseConnection("neon", realNeonUrl, 5000);
  const t1Elapsed = Date.now() - t1Start;
  console.log(`Result: ok=${res1.ok}, latency=${res1.latencyMs}ms, detail="${res1.detail}", elapsed=${t1Elapsed}ms, error="${res1.error || "none"}"`);

  if (!res1.ok || !res1.detail?.includes("SELECT 1")) {
    console.error(`FAIL: Test 1 expected ok: true with SELECT 1 verification. Got error: ${res1.error}`);
    process.exit(1);
  }
  console.log("-> PASS: Live Neon probe succeeded and executed SELECT 1 cleanly.");

  // 2. Test Invalid Credentials (Wrong Password)
  console.log("\n[TEST 2] Authentication failure against Neon with wrong password...");
  const badAuthUrl = realNeonUrl.replace(/:npg_[^@]+@/, ":wrong_password_12345@");
  const res2 = await probeDatabaseConnection("neon", badAuthUrl, 5000);
  console.log(`Result: ok=${res2.ok}, error="${res2.error}"`);

  if (res2.ok) {
    console.error("FAIL: Test 2 expected ok: false on wrong password.");
    process.exit(1);
  }
  if (!res2.error?.includes("Authentication failed")) {
    console.error(`FAIL: Test 2 expected actionable auth error, got: ${res2.error}`);
    process.exit(1);
  }
  if (res2.error?.includes("wrong_password_12345") || res2.error?.includes("neondb_owner")) {
    console.error("FAIL: Test 2 leaked credentials in error message!");
    process.exit(1);
  }
  console.log("-> PASS: Auth failure mapped correctly to actionable guidance without credential leakage.");

  // 3. Test Strict Timeout on Unreachable IP (configured for 1500ms)
  console.log("\n[TEST 3] Hard timeout on non-routable IP (10.255.255.1:5432, timeout=1500ms)...");
  const unreachableUrl = "postgresql://user:secretpass@10.255.255.1:5432/testdb";
  const t3Start = Date.now();
  const res3 = await probeDatabaseConnection("postgresql", unreachableUrl, 1500);
  const t3Elapsed = Date.now() - t3Start;
  console.log(`Result: ok=${res3.ok}, elapsed=${t3Elapsed}ms, error="${res3.error}"`);

  if (res3.ok) {
    console.error("FAIL: Test 3 expected ok: false on unreachable IP.");
    process.exit(1);
  }
  // Elapsed should be right around 1500ms (within variance 1400-2500ms)
  if (t3Elapsed > 3000) {
    console.error(`FAIL: Test 3 took ${t3Elapsed}ms, exceeding acceptable timeout bounds.`);
    process.exit(1);
  }
  if (!res3.error?.includes("timed out")) {
    console.error(`FAIL: Test 3 expected timeout error message, got: ${res3.error}`);
    process.exit(1);
  }
  if (res3.error?.includes("secretpass")) {
    console.error("FAIL: Test 3 leaked password in error message!");
    process.exit(1);
  }
  console.log(`-> PASS: Hard timeout aborted connection in ${t3Elapsed}ms with sanitized timeout error.`);

  // 4. Test Scheme Validation
  console.log("\n[TEST 4] Invalid URI scheme...");
  const res4 = await probeDatabaseConnection("postgresql", "http://example.com/db");
  if (res4.ok || !res4.error?.includes("Invalid connection string scheme")) {
    console.error("FAIL: Test 4 expected scheme validation error.");
    process.exit(1);
  }
  console.log("-> PASS: Invalid scheme rejected immediately.");

  console.log("\n=== ALL BQ-02 LIVE PROBE TESTS PASSED ===");
}

main().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});

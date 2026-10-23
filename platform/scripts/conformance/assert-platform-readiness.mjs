import assert from "node:assert/strict";

const endpoint = process.argv[2] ?? "http://127.0.0.1:3000/api/health";

async function main() {
  let response;
  try {
    response = await fetch(endpoint, { signal: AbortSignal.timeout(10_000) });
  } catch {
    process.exitCode = 1;
    return;
  }

  if (!response.ok) {
    process.exitCode = 1;
    return;
  }

  let health;
  try {
    health = await response.json();
  } catch {
    process.exitCode = 1;
    return;
  }

  const requiredServicesReady =
    health?.services?.database === "operational" &&
    health?.registry === "available" &&
    health?.skillCatalog === "available";
  const unaccountedDegradations = (health?.degradedServices ?? [])
    .filter((service) => service !== "cas-storage");

  if (!requiredServicesReady || unaccountedDegradations.length > 0) {
    process.exitCode = 1;
    return;
  }

  const casStorage = health?.services?.casStorage ?? health?.casStorage ?? "unreported";
  const overallStatus = health?.status ?? "unreported";
  assert.equal(typeof health.timestamp, "string", "health response omitted its timestamp");
  console.log(
    `Required conformance services ready; overall health=${overallStatus}; CAS storage=${casStorage} (not exercised by this suite).`,
  );
}

main().catch((error) => {
  console.error("Platform readiness probe failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});

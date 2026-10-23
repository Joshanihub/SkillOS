import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const platformRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const probes = [
  {
    name: "external-auth-redirect-allowed",
    file: "src/lib/auth-redirect-policy.ts",
    find: '!value.startsWith("//")',
    replace: 'value.startsWith("//")',
    testFile: "src/lib/auth-redirect-policy.test.ts",
  },
  {
    name: "admin-role-check-bypassed",
    file: "src/lib/admin-access.ts",
    find: 'if (user.role !== "admin") return false;',
    replace: "if (false) return false;",
    testFile: "src/lib/admin-access.test.ts",
  },
  {
    name: "rate-limit-denial-ignored",
    file: "src/lib/rate-limit-policy.ts",
    find: "return !result.success;",
    replace: "return false;",
    testFile: "src/lib/rate-limit-policy.test.ts",
  },
  {
    name: "paid-checkout-guard-bypassed",
    file: "src/lib/billing-checkout-policy.ts",
    find: 'subscription.plan !== "free"',
    replace: 'subscription.plan === "free"',
    testFile: "src/lib/billing-checkout-policy.test.ts",
  },
];

function runTest(testFile) {
  try {
    execFileSync(process.execPath, ["--import", "tsx", "--test", testFile], {
      cwd: platformRoot,
      env: process.env,
      stdio: "pipe",
    });
    return 0;
  } catch (error) {
    if (typeof error?.status === "number") return error.status;
    throw error;
  }
}

async function main() {
  assert.ok(probes.length > 0, "No mutation probes are configured.");
  const survivors = [];

  for (const probe of probes) {
    const filePath = path.join(platformRoot, probe.file);
    const original = await readFile(filePath, "utf8");
    assert.ok(original.includes(probe.find), `Mutation target not found: ${probe.name}`);

    const baselineExitCode = runTest(probe.testFile);
    assert.equal(baselineExitCode, 0, `Baseline test failed before mutation: ${probe.testFile}`);

    const mutated = original.replace(probe.find, probe.replace);
    assert.notEqual(mutated, original, `Mutation did not change source: ${probe.name}`);

    try {
      await writeFile(filePath, mutated, "utf8");
      const mutatedExitCode = runTest(probe.testFile);
      if (mutatedExitCode === 0) {
        survivors.push(probe.name);
        console.error(`SURVIVED: ${probe.name}`);
      } else {
        console.log(`KILLED: ${probe.name}`);
      }
    } finally {
      await writeFile(filePath, original, "utf8");
    }
  }

  if (survivors.length > 0) {
    throw new Error(`Mutation probes survived: ${survivors.join(", ")}`);
  }
  console.log(`PASS: ${probes.length}/${probes.length} policy mutations were detected by passing baseline tests.`);
}

main().catch((error) => {
  console.error("Mutation probe failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});

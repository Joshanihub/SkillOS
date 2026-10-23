import assert from "node:assert/strict";
import { getAllSkills } from "../../src/lib/skill-reader";
import { prisma } from "../../src/lib/prisma";

const platformUrl = process.env.CONFORMANCE_PLATFORM_URL ?? "http://127.0.0.1:3000";

function sorted(values: string[]): string[] {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function difference(expected: string[], actual: string[]): string[] {
  const actualSet = new Set(actual);
  return expected.filter((value) => !actualSet.has(value));
}

async function main(): Promise<void> {
  const packagedSkills = await getAllSkills();
  assert.ok(packagedSkills.length > 0, "The packaged registry is empty.");

  const databaseSkills = await prisma.skill.findMany({
    where: { featureFlag: true, status: { not: "deprecated" } },
    select: { skillName: true, accessLevel: true },
  });
  const packagedNames = sorted(packagedSkills.map((skill) => skill.skillName));
  const databaseNames = sorted(databaseSkills.map((skill) => skill.skillName));
  const missingInDatabase = difference(packagedNames, databaseNames);
  const extraInDatabase = difference(databaseNames, packagedNames);
  assert.deepEqual(missingInDatabase, [], `Database is missing packaged skills: ${missingInDatabase.join(", ")}`);
  assert.deepEqual(extraInDatabase, [], `Database has unexpected visible skill rows: ${extraInDatabase.join(", ")}`);

  const response = await fetch(new URL("/api/skills", platformUrl), { headers: { accept: "application/json" } });
  assert.equal(response.status, 200, `GET /api/skills returned HTTP ${response.status}`);
  const body: unknown = await response.json();
  assert.ok(Array.isArray(body), "GET /api/skills did not return a JSON array.");
  const apiNames = sorted(body.map((skill: { skillName?: unknown }) => {
    assert.equal(typeof skill?.skillName, "string", "GET /api/skills returned an item without skillName.");
    return skill.skillName as string;
  }));
  const expectedPublicNames = sorted(
    packagedSkills.filter((skill) => skill.accessLevel === "ordinary").map((skill) => skill.skillName),
  );
  const missingInApi = difference(expectedPublicNames, apiNames);
  const extraInApi = difference(apiNames, expectedPublicNames);
  assert.deepEqual(missingInApi, [], `Public API is missing ordinary skills: ${missingInApi.join(", ")}`);
  assert.deepEqual(extraInApi, [], `Public API exposed unexpected skills: ${extraInApi.join(", ")}`);

  console.log(`PASS: packaged registry ${packagedNames.length}; database mirror ${databaseNames.length}; public ordinary API ${apiNames.length}.`);
}

main()
  .catch((error: unknown) => {
    console.error("Registry reconciliation failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

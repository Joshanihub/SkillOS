import assert from "node:assert/strict";
import test from "node:test";
import { getProductionDatabaseGuardError, isNeonDatabaseUrl } from "./production-guard";

test("blocks Neon branch and pooler URLs outside production", () => {
  assert.equal(isNeonDatabaseUrl("postgresql://user:pass@ep-branch-pooler.example.neon.tech/db"), true);
  assert.match(
    getProductionDatabaseGuardError(
      "development",
      "postgresql://user:pass@ep-branch-pooler.example.neon.tech/db",
    ) ?? "",
    /local Docker Postgres/,
  );
});

test("allows the local Docker database and does not block production Neon", () => {
  assert.equal(isNeonDatabaseUrl("postgresql://skillos:local@127.0.0.1:5433/skillos_dev"), false);
  assert.equal(
    getProductionDatabaseGuardError(
      "development",
      "postgresql://skillos:local@127.0.0.1:5433/skillos_dev",
    ),
    null,
  );
  assert.equal(
    getProductionDatabaseGuardError(
      "production",
      "postgresql://user:pass@ep-production.neon.tech/db",
    ),
    null,
  );
});

test("checks the direct migration URL even when the runtime URL is local", () => {
  assert.match(
    getProductionDatabaseGuardError(
      "test",
      "postgresql://skillos:local@127.0.0.1:5433/skillos_dev",
      "postgresql://user:pass@ep-branch.neon.tech/db",
    ) ?? "",
    /DATABASE_URL or DIRECT_URL/,
  );
});

test("malformed database URLs do not crash the guard helper", () => {
  assert.equal(isNeonDatabaseUrl("not a database url"), false);
  assert.equal(getProductionDatabaseGuardError("test", "not a database url"), null);
});

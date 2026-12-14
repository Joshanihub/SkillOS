import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { CircuitBreaker, DbErrorCode } from "./db-circuit-breaker";

test("CircuitBreaker classifies closed Postgres connections and P1017 as DB_UNREACHABLE", () => {
  const cb = new CircuitBreaker();
  assert.equal(
    cb.classifyError(new Error("Error in PostgreSQL connection: Error { kind: Closed, cause: None }")),
    DbErrorCode.DB_UNREACHABLE,
  );
  assert.equal(
    cb.classifyError(
      new Prisma.PrismaClientKnownRequestError("Server has closed the connection.", {
        code: "P1017",
        clientVersion: "5.22.0",
      }),
    ),
    DbErrorCode.DB_UNREACHABLE,
  );
});

test("CircuitBreaker classifies P2024 pool timeout as DB_TIMEOUT", () => {
  const cb = new CircuitBreaker();
  assert.equal(
    cb.classifyError(
      new Prisma.PrismaClientKnownRequestError("Pool timeout", {
        code: "P2024",
        clientVersion: "5.22.0",
      }),
    ),
    DbErrorCode.DB_TIMEOUT,
  );
});

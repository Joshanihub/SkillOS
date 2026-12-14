import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { classifyError, createErrorResponse } from "./api-response";

function makeKnownPrismaError(code: string, message: string) {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: "5.22.0",
  });
}

test("classifyError maps P2021/P2022 missing schema objects to retryable SERVICE_UNAVAILABLE (503), not VALIDATION_ERROR (400)", () => {
  const p2021 = makeKnownPrismaError(
    "P2021",
    "\nInvalid `prisma.connector.findMany()` invocation:\n\nThe table `public.Connector` does not exist in the current database.",
  );
  const classified = classifyError(p2021);
  assert.equal(classified.code, "SERVICE_UNAVAILABLE");
  assert.equal(classified.retryable, true);

  const res = createErrorResponse(classified.code, { requestId: classified.requestId });
  assert.equal(res.status, 503);
});

test("classifyError maps P1017 closed connection to DB_UNREACHABLE (503) and P2024 pool timeout to DB_TIMEOUT (504)", () => {
  const p1017 = makeKnownPrismaError("P1017", "Server has closed the connection.");
  assert.equal(classifyError(p1017).code, "DB_UNREACHABLE");
  assert.equal(createErrorResponse("DB_UNREACHABLE").status, 503);

  const p2024 = makeKnownPrismaError("P2024", "Timed out fetching a new connection from the connection pool.");
  assert.equal(classifyError(p2024).code, "DB_TIMEOUT");
  assert.equal(createErrorResponse("DB_TIMEOUT").status, 504);
});

test("classifyError does not classify unknown PrismaClientKnownRequestError with 'Invalid invocation' as 400 VALIDATION_ERROR", () => {
  const p2010 = makeKnownPrismaError("P2010", "Invalid `prisma.$queryRaw()` invocation: Raw query failed.");
  assert.equal(classifyError(p2010).code, "INTERNAL_ERROR");
  assert.equal(createErrorResponse("INTERNAL_ERROR").status, 500);
});

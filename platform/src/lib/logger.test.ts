import assert from "node:assert/strict";
import { test } from "node:test";
import { logger } from "./logger";

test("logger methods execute without throwing", () => {
  assert.doesNotThrow(() => {
    logger.debug("debug message", { key: "value" });
    logger.info("info message", { count: 42 });
    logger.warn("warn message", { limit: 100 });
    logger.error("error message", { error: "something failed" });
  });
});

test("logger.exception extracts error properties safely", () => {
  assert.doesNotThrow(() => {
    const error = new Error("Connection timeout");
    logger.exception("Failed to connect", error, { host: "localhost" });
  });
});

test("logger.child creates scoped context logger", () => {
  const child = logger.child({ requestId: "req-123", service: "auth" });
  assert.equal(typeof child.info, "function");
  assert.equal(typeof child.error, "function");
  assert.doesNotThrow(() => {
    child.info("User logged in", { userId: "user-456" });
  });
});

import assert from "node:assert/strict";
import { after, test } from "node:test";
import { isWorkflowExecutionEnabled } from "./workflow-execution";

const savedEnvironment = { ...process.env };

after(() => {
  process.env = { ...savedEnvironment };
});

function configureWorkflowExecution(environment: "development" | "production"): void {
  Reflect.set(process.env, "NODE_ENV", environment);
  process.env.WORKFLOW_EXECUTION_ENABLED = "true";
  process.env.WORKER_SECRET = "worker-test-secret";
  process.env.MCP_SERVER_URL = "https://skillos.example/api/mcp";
  process.env.AUTH_SECRET = "workflow-execution-test-secret-with-at-least-32-bytes";
  process.env.OPENAI_API_KEY = "test-provider-key";
}

test("production workflow execution requires both Inngest production keys", () => {
  configureWorkflowExecution("production");
  delete process.env.INNGEST_EVENT_KEY;
  delete process.env.INNGEST_SIGNING_KEY;
  assert.equal(isWorkflowExecutionEnabled(), false);

  process.env.INNGEST_EVENT_KEY = "test-event-key";
  process.env.INNGEST_SIGNING_KEY = "test-signing-key";
  assert.equal(isWorkflowExecutionEnabled(), true);
});

test("development can use the local Inngest dev server without production keys", () => {
  configureWorkflowExecution("development");
  delete process.env.INNGEST_EVENT_KEY;
  delete process.env.INNGEST_SIGNING_KEY;
  assert.equal(isWorkflowExecutionEnabled(), true);
});

test("workflow execution remains disabled unless its explicit flag is true", () => {
  configureWorkflowExecution("development");
  process.env.WORKFLOW_EXECUTION_ENABLED = "false";
  assert.equal(isWorkflowExecutionEnabled(), false);
});

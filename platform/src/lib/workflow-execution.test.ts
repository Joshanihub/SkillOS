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
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  process.env.AUTH_SECRET = "workflow-execution-test-secret-with-at-least-32-bytes";
  delete process.env.OPENAI_API_KEY;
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

test("production workflow execution derives its own MCP route when the legacy URL is stale or missing", () => {
  configureWorkflowExecution("production");
  process.env.INNGEST_EVENT_KEY = "test-event-key";
  process.env.INNGEST_SIGNING_KEY = "test-signing-key";
  process.env.MCP_SERVER_URL = "https://legacy-runtime.example/sse";
  assert.equal(isWorkflowExecutionEnabled(), true);

  delete process.env.MCP_SERVER_URL;
  assert.equal(isWorkflowExecutionEnabled(), true);
});

test("development can use the local Inngest dev server without production keys", () => {
  configureWorkflowExecution("development");
  delete process.env.INNGEST_EVENT_KEY;
  delete process.env.INNGEST_SIGNING_KEY;
  assert.equal(isWorkflowExecutionEnabled(), true);
});

test("development still requires an explicitly configured MCP endpoint", () => {
  configureWorkflowExecution("development");
  delete process.env.MCP_SERVER_URL;
  assert.equal(isWorkflowExecutionEnabled(), false);
});

test("workflow execution remains disabled unless its explicit flag is true", () => {
  configureWorkflowExecution("development");
  process.env.WORKFLOW_EXECUTION_ENABLED = "false";
  assert.equal(isWorkflowExecutionEnabled(), false);
});

test("shared workflow infrastructure gate does not require one global OpenAI key", () => {
  configureWorkflowExecution("development");
  delete process.env.OPENAI_API_KEY;
  assert.equal(isWorkflowExecutionEnabled(), true);
});

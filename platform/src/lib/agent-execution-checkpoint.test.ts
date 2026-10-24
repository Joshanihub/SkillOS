import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AGENT_RESPONSE_CHECKPOINT_VERSION,
  AgentExecutionCheckpointError,
  commitAgentExecutionResponse,
  readAgentResponseCheckpoint,
  type AgentExecutionCheckpointSnapshot,
  type AgentExecutionCheckpointStore,
  type AgentExecutionCheckpointUpdate,
} from "./agent-execution-checkpoint";

const FIXED_TIME = new Date("2026-10-24T12:00:00.000Z");
const RESPONSE = { summary: "provider result" };

function createStore(initial: AgentExecutionCheckpointSnapshot | null) {
  let current = initial ? { ...initial } : null;
  let transitionCount = 0;
  const updates: AgentExecutionCheckpointUpdate[] = [];
  const store: AgentExecutionCheckpointStore = {
    read: async () => current ? { ...current } : null,
    transition: async (_executionId, expectedStatus, update) => {
      transitionCount += 1;
      if (!current || current.status !== expectedStatus) return false;
      current = { ...current, ...update };
      updates.push(update);
      return true;
    },
  };
  return {
    store,
    updates,
    readCurrent: () => current,
    get transitionCount() { return transitionCount; },
    setCurrent: (next: AgentExecutionCheckpointSnapshot | null) => { current = next; },
  };
}

test("running execution stores its response and completes with a compare-and-set transition", async () => {
  const fake = createStore({ status: "running", metadata: { pauseRequestedAt: "older" }, output: null });
  const result = await commitAgentExecutionResponse({
    executionId: "execution-1",
    output: RESPONSE,
    metadata: { modelName: "test-model", durationMs: 12 },
    store: fake.store,
    now: () => new Date(FIXED_TIME),
  });

  assert.equal(result, "completed");
  assert.equal(fake.readCurrent()?.status, "success");
  assert.deepEqual(fake.readCurrent()?.output, RESPONSE);
  assert.equal((fake.readCurrent()?.metadata as Record<string, unknown>).pauseRequestedAt, "older");
  assert.equal((fake.readCurrent()?.metadata as Record<string, unknown>).modelName, "test-model");
  assert.equal((fake.readCurrent()?.metadata as Record<string, unknown>).responseCheckpointVersion, undefined);
});

test("pausing execution atomically saves the response and an acknowledged checkpoint", async () => {
  const fake = createStore({ status: "pausing", metadata: { pauseRequestedAt: "2026-10-24T11:59:00.000Z" }, output: null });
  const result = await commitAgentExecutionResponse({
    executionId: "execution-1",
    output: RESPONSE,
    store: fake.store,
    now: () => new Date(FIXED_TIME),
  });

  assert.equal(result, "paused_checkpointed");
  const saved = fake.readCurrent();
  assert.equal(saved?.status, "paused");
  assert.deepEqual(saved?.output, RESPONSE);
  const checkpoint = readAgentResponseCheckpoint(saved?.metadata, saved?.output);
  assert.deepEqual(checkpoint, {
    kind: "valid",
    output: RESPONSE,
    checkpointedAt: FIXED_TIME.toISOString(),
  });
  assert.equal((saved?.metadata as Record<string, unknown>).pauseAcknowledgedAt, FIXED_TIME.toISOString());
});

test("pause winning between the status read and completion write retries into a saved checkpoint", async () => {
  const fake = createStore({ status: "running", metadata: {}, output: null });
  const realTransition = fake.store.transition;
  let injectedRace = false;
  const racedStore: AgentExecutionCheckpointStore = {
    read: fake.store.read,
    transition: async (id, expectedStatus, update) => {
      if (!injectedRace) {
        injectedRace = true;
        fake.setCurrent({ status: "pausing", metadata: { pauseRequestedAt: FIXED_TIME.toISOString() }, output: null });
        return false;
      }
      return realTransition(id, expectedStatus, update);
    },
  };

  const result = await commitAgentExecutionResponse({
    executionId: "execution-1",
    output: RESPONSE,
    store: racedStore,
    now: () => new Date(FIXED_TIME),
  });

  assert.equal(result, "paused_checkpointed");
  assert.equal(fake.readCurrent()?.status, "paused");
  assert.deepEqual(fake.readCurrent()?.output, RESPONSE);
  assert.equal(fake.transitionCount, 1);
});

test("termination wins without persisting a response as a completed result", async () => {
  const fake = createStore({ status: "terminating", metadata: {}, output: null });
  const result = await commitAgentExecutionResponse({
    executionId: "execution-1",
    output: RESPONSE,
    store: fake.store,
    now: () => new Date(FIXED_TIME),
  });

  assert.equal(result, "terminated");
  assert.equal(fake.readCurrent()?.status, "terminated");
  assert.equal(fake.readCurrent()?.output, null);
});

test("invalid or incomplete response checkpoints are not treated as reusable", () => {
  const validMetadata = {
    responseCheckpointVersion: AGENT_RESPONSE_CHECKPOINT_VERSION,
    responseCheckpointedAt: FIXED_TIME.toISOString(),
  };
  assert.equal(readAgentResponseCheckpoint({}, RESPONSE).kind, "none");
  assert.equal(readAgentResponseCheckpoint(validMetadata, RESPONSE).kind, "valid");
  assert.equal(readAgentResponseCheckpoint(validMetadata, null).kind, "invalid");
  assert.equal(readAgentResponseCheckpoint({ ...validMetadata, responseCheckpointVersion: 99 }, RESPONSE).kind, "invalid");
  assert.equal(readAgentResponseCheckpoint({ ...validMetadata, responseCheckpointedAt: "bad-date" }, RESPONSE).kind, "invalid");
  assert.equal(readAgentResponseCheckpoint(validMetadata, []).kind, "invalid");
});

test("missing execution and repeated compare-and-set conflicts never claim a response was saved", async () => {
  const missing = createStore(null);
  await assert.rejects(
    commitAgentExecutionResponse({ executionId: "missing", output: RESPONSE, store: missing.store }),
    AgentExecutionCheckpointError,
  );

  const conflict: AgentExecutionCheckpointStore = {
    read: async () => ({ status: "running", metadata: {}, output: null }),
    transition: async () => false,
  };
  await assert.rejects(
    commitAgentExecutionResponse({ executionId: "execution-1", output: RESPONSE, store: conflict }),
    /state kept changing/,
  );
});

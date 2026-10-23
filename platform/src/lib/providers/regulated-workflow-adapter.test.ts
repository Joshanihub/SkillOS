import assert from "node:assert/strict";
import test from "node:test";
import { RegulatedWorkflowAdapter } from "./regulated-workflow-adapter";

test("regulated adapter does not issue a compliance verdict without an evaluator", async () => {
  const adapter = new RegulatedWorkflowAdapter();
  const result = await adapter.processRegulatedTask({ jurisdiction: "KE" } as never);

  assert.equal(result.success, false);
  assert.equal(result.status, "UNAVAILABLE");
  assert.equal(result.complianceVerdict, "NOT_EVALUATED");
  assert.match(result.reason, /No record was processed/);
});

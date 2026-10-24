import assert from "node:assert/strict";
import test from "node:test";
import { submitUserGuideFeedback, UserGuideFeedbackRequestError } from "./user-guide-feedback-client";

const submission = {
  feedbackKey: "00000000-0000-4000-8000-000000000001",
  rating: "unhelpful" as const,
  reasonCategory: "confusing" as const,
  currentPath: "/dashboard",
};

test("Guide feedback client resolves only after the API confirms a saved record", async () => {
  const savedId = await submitUserGuideFeedback(submission, async (url, init) => {
    assert.equal(url, "/api/user-guide/feedback");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), submission);
    return Response.json({ ok: true, id: "feedback_123" }, { status: 200 });
  });

  assert.equal(savedId, "feedback_123");
});

test("Guide feedback client rejects an HTTP error even if its body claims success", async () => {
  await assert.rejects(
    submitUserGuideFeedback(submission, async () => Response.json({ ok: true, id: "fake" }, { status: 503 })),
    (error: unknown) => error instanceof UserGuideFeedbackRequestError && error.status === 503,
  );
});

test("Guide feedback client rejects malformed success responses", async () => {
  await assert.rejects(
    submitUserGuideFeedback(submission, async () => Response.json({ ok: true }, { status: 200 })),
    (error: unknown) => error instanceof UserGuideFeedbackRequestError && error.status === 200,
  );
});

test("Guide feedback client reports network failures as unsaved", async () => {
  await assert.rejects(
    submitUserGuideFeedback(submission, async () => { throw new TypeError("network unavailable"); }),
    (error: unknown) => error instanceof UserGuideFeedbackRequestError && error.status === null,
  );
});

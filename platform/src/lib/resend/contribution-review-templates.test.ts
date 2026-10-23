import assert from "node:assert/strict";
import { test } from "node:test";
import {
  skillApprovedPendingReleaseTemplate,
  skillRejectedTemplate,
} from "./templates";

test("pending source release notice explicitly says the skill is not live", () => {
  const rendered = skillApprovedPendingReleaseTemplate({
    recipient: { email: "author@example.invalid", name: "Author" },
    skillName: "robotics_skill",
    slug: "robotics_skill",
    reviewUrl: "https://founderskillos.xyz/studio",
  });
  assert.match(rendered.subject, /Approved for source release/);
  assert.match(rendered.html, /not live in the public registry yet/i);
  assert.match(rendered.html, /reviewed source change and deployment/i);
});

test("rejection and changes-requested notices use accurate outcome wording and escape reviewer input", () => {
  const rejected = skillRejectedTemplate({
    recipient: { email: "author@example.invalid", name: "Author" },
    skillName: "unsafe <skill>",
    slug: "unsafe-skill",
    reason: "<script>alert(1)</script>",
    editUrl: "https://founderskillos.xyz/studio",
    decision: "rejected",
  });
  assert.match(rejected.html, /Submission not approved/);
  assert.match(rejected.html, /&lt;script&gt;/);
  assert.doesNotMatch(rejected.html, /<script>/);

  const changesRequested = skillRejectedTemplate({
    recipient: { email: "author@example.invalid", name: "Author" },
    skillName: "workflow_skill",
    slug: "workflow_skill",
    reason: "Please add a recovery condition.",
    editUrl: "https://founderskillos.xyz/studio",
    decision: "changes_requested",
  });
  assert.match(changesRequested.html, /Updates Required/);
  assert.match(changesRequested.html, /resubmit it for review/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createUpdatesEtag, ifNoneMatchMatches } from "./updates-etag";

test("updates etag is stable for the same user and response", () => {
  const response = { skills: 2, changelog: 1 };
  assert.equal(createUpdatesEtag("user-a", response), createUpdatesEtag("user-a", response));
});

test("updates etag changes with the user or response", () => {
  const response = { skills: 2 };
  assert.notEqual(createUpdatesEtag("user-a", response), createUpdatesEtag("user-b", response));
  assert.notEqual(createUpdatesEtag("user-a", response), createUpdatesEtag("user-a", { skills: 3 }));
});

test("If-None-Match supports weak, multiple, and wildcard validators", () => {
  assert.equal(ifNoneMatchMatches('"tag", W/"current"', 'W/"current"'), true);
  assert.equal(ifNoneMatchMatches("*", 'W/"current"'), true);
  assert.equal(ifNoneMatchMatches('"other"', 'W/"current"'), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { getWelcomeMessage } from "./init";

const cliPackage = require("../../package.json") as { version: string };

test("CLI welcome uses the package version and does not promise a fixed catalog size", () => {
  const welcome = getWelcomeMessage();

  assert.ok(welcome.includes(`Version ${cliPackage.version}`));
  assert.match(welcome, /current governed skill registry/i);
  assert.match(welcome, /availability depends on each skill's access requirements/i);
  assert.doesNotMatch(welcome, /\b\d+\+? specialized skills\b/i);
});

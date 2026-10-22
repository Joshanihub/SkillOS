// Next's `server-only` marker throws when server modules are imported by the
// standalone Node test runner. Tests still exercise the real server code; this
// test-only preload replaces only the marker package with its empty export.
const Module = require("node:module");
const loadModule = Module._load;

Module._load = function loadTestModule(request, parent, isMain) {
  if (request === "server-only") return {};
  return loadModule.call(this, request, parent, isMain);
};

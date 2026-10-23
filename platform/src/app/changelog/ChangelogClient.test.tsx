import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import type { SerializedChangelogEntry } from "./ChangelogClient";

const require = createRequire(import.meta.url);

const ENTRY: SerializedChangelogEntry = {
  id: "release-entry-1",
  version: "2.0.0",
  releaseDate: "2026-10-23T00:00:00.000Z",
  type: "FEATURE",
  title: "Publish the detail route",
  description: "A visitor can open a full release note from the changelog list.",
  affectedSections: ["changelog"],
  isBreaking: false,
};

test("changelog entry titles navigate to their public detail pages", () => {
  require.extensions[".css"] = (module) => {
    module.exports = {
      default: new Proxy({}, { get: (_target, key) => String(key) }),
    };
  };
  const { ChangelogClient } = require("./ChangelogClient") as typeof import("./ChangelogClient");
  const markup = renderToStaticMarkup(React.createElement(ChangelogClient, {
    entries: [ENTRY],
    currentPage: 1,
    pageCount: 1,
    pageSize: 50,
    totalEntries: 1,
  }));

  assert.match(markup, /<h3><a[^>]*href="\/changelog\/release-entry-1"[^>]*>Publish the detail route<\/a><\/h3>/);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  getMarketplaceCollectionHref,
  getMarketplaceUpdateHref,
  getUpdateEventHref,
} from "./marketplace-update-links";

test("skill updates link to the existing registry detail route by skill name", () => {
  assert.equal(
    getMarketplaceUpdateHref("skill", "agentic_orchestrator"),
    "/skills/agentic_orchestrator",
  );
});

test("connector updates link to the existing catalog card by slug", () => {
  assert.equal(
    getMarketplaceUpdateHref("connector", "google drive"),
    "/connectors#connector-google%20drive",
  );
});

test("workflow updates link to the existing template card by id", () => {
  assert.equal(
    getMarketplaceUpdateHref("workflow", "template-123"),
    "/marketplace/templates#template-template-123",
  );
});

test("removed legacy marketplace items fall back to their existing catalogs", () => {
  assert.equal(getMarketplaceCollectionHref("skill"), "/skills");
  assert.equal(getMarketplaceCollectionHref("connector"), "/connectors");
  assert.equal(getMarketplaceCollectionHref("workflow"), "/marketplace/templates");
});

test("persisted skill events prefer the reference and use the ID-compatible detail route", () => {
  assert.equal(
    getUpdateEventHref({
      itemType: "skill",
      itemRef: "skill-record-123",
      href: "/marketplace/skills/stale-slug",
    }),
    "/marketplace/skills/skill-record-123",
  );
});

test("persisted changelog events replace stale links with their detail route", () => {
  assert.equal(
    getUpdateEventHref({ itemType: "changelog", itemRef: "release-123", href: "/changelog" }),
    "/changelog/release-123",
  );
});

test("unknown persisted event types keep their existing link", () => {
  assert.equal(
    getUpdateEventHref({ itemType: "custom", itemRef: "custom-123", href: "/custom/custom-123" }),
    "/custom/custom-123",
  );
});

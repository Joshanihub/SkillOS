import assert from "node:assert/strict";
import test from "node:test";
import { getMarketplaceCollectionHref, getMarketplaceUpdateHref } from "./marketplace-update-links";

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

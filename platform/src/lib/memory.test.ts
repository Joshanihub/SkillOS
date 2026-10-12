import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_MEMORIES,
  exportMemoryContext,
  MemoryRecordData,
} from "./memory";

describe("BQ-12: Memory Layer & Native PostgreSQL Tag Verification", () => {
  test("INITIAL_MEMORIES contains valid seeded records with native string arrays for tags", () => {
    assert.ok(INITIAL_MEMORIES.length >= 4, "Should have at least 4 initial memories");

    for (const mem of INITIAL_MEMORIES) {
      assert.ok(mem.id, "Memory must have an id");
      assert.ok(mem.title, "Memory must have a title");
      assert.ok(mem.content, "Memory must have content");
      assert.ok(Array.isArray(mem.tags), "Tags must be a native JavaScript array");
      assert.ok(mem.tags.length > 0, "Initial memory should have at least one tag");
      for (const tag of mem.tags) {
        assert.strictEqual(typeof tag, "string", "Each tag must be a string");
        assert.ok(tag.length > 0, "Tag string must not be empty");
      }
      assert.ok(
        ["adr", "standard", "execution_pattern", "agent_context"].includes(mem.category),
        `Category '${mem.category}' must be one of the valid MemoryCategory types`
      );
    }
  });

  test("exportMemoryContext formats markdown with correctly joined tags", () => {
    const sampleRecords: MemoryRecordData[] = [
      {
        id: "test_01",
        title: "Test ADR",
        category: "adr",
        content: "We choose PostgreSQL native arrays over JSON strings.",
        tags: ["database", "postgres", "arrays"],
        authorSkill: "software-architect",
        timestamp: "2026-09-12T00:00:00.000Z",
      },
      {
        id: "test_02",
        title: "Test Pattern",
        category: "execution_pattern",
        content: "Always validate tags input as string array.",
        tags: ["security"],
        timestamp: "2026-09-12T01:00:00.000Z",
      },
    ];

    const exported = exportMemoryContext(sampleRecords);

    assert.ok(exported.includes("# SkillOS Labs Inc Project Memory Context Export"));
    assert.ok(exported.includes("## [ADR] Test ADR"));
    assert.ok(exported.includes("**Tags:** database, postgres, arrays"));
    assert.ok(exported.includes("We choose PostgreSQL native arrays over JSON strings."));
    assert.ok(exported.includes("## [EXECUTION_PATTERN] Test Pattern"));
    assert.ok(exported.includes("**Tags:** security"));
    assert.ok(exported.includes("**Author Skill:** User")); // Default fallback when authorSkill is undefined
  });

  test("exportMemoryContext handles empty tags gracefully", () => {
    const record: MemoryRecordData = {
      id: "test_03",
      title: "No Tags Memory",
      category: "standard",
      content: "This record has empty tags.",
      tags: [],
      timestamp: "2026-09-12T02:00:00.000Z",
    };

    const exported = exportMemoryContext([record]);
    assert.ok(exported.includes("**Tags:** "));
    assert.ok(exported.includes("No Tags Memory"));
  });

  test("Tags filtering logic handles single tag and multi-tag queries", () => {
    const mems: MemoryRecordData[] = INITIAL_MEMORIES;

    // Filter by single tag "security"
    const securityMems = mems.filter((m) => m.tags.includes("security"));
    assert.ok(securityMems.length >= 2, "Should find at least 2 memories with tag 'security'");
    for (const m of securityMems) {
      assert.ok(m.tags.includes("security"));
    }

    // Filter by tag "database"
    const dbMems = mems.filter((m) => m.tags.includes("database"));
    assert.strictEqual(dbMems.length, 1);
    assert.strictEqual(dbMems[0].id, "mem_01");

    // Multi-tag search (hasSome)
    const queryTags = ["standards", "payments"];
    const multiTagMems = mems.filter((m) => m.tags.some((t) => queryTags.includes(t)));
    assert.strictEqual(multiTagMems.length, 2);
    assert.ok(multiTagMems.some((m) => m.id === "mem_02"));
    assert.ok(multiTagMems.some((m) => m.id === "mem_03"));
  });
});

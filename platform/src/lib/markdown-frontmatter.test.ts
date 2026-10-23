import test from "node:test";
import assert from "node:assert/strict";
import {
  parseMarkdownFrontmatter,
  stringifyMarkdownFrontmatter,
} from "./markdown-frontmatter";

test("markdown frontmatter parser handles BOM, CRLF, arrays, and body bytes", () => {
  const markdown = "\uFEFF---\r\nskill_name: audit_specialist\r\ntags:\r\n  - security\r\n  - governance\r\n---\r\n\r\n# Body\r\n";
  const parsed = parseMarkdownFrontmatter(markdown);

  assert.equal(parsed.data.skill_name, "audit_specialist");
  assert.deepEqual(parsed.data.tags, ["security", "governance"]);
  assert.equal(parsed.frontmatterText.includes("skill_name"), true);
  assert.equal(parsed.content, "\r\n# Body\r\n");
});

test("markdown frontmatter parser leaves documents without metadata unchanged", () => {
  const markdown = "# Plain Markdown\n\nNo frontmatter here.";
  const parsed = parseMarkdownFrontmatter(markdown);
  assert.deepEqual(parsed.data, {});
  assert.equal(parsed.frontmatterText, "");
  assert.equal(parsed.content, markdown);
});

test("markdown frontmatter parser rejects duplicate keys, aliases, and non-mapping values", () => {
  assert.throws(() => parseMarkdownFrontmatter("---\nname: first\nname: second\n---\nbody"));
  assert.throws(() => parseMarkdownFrontmatter("---\nanchor: &secret value\ncopy: *secret\n---\nbody"));
  assert.throws(() => parseMarkdownFrontmatter("---\n- one\n- two\n---\nbody"));
});

test("markdown frontmatter stringifier preserves body and round-trips metadata", () => {
  const body = "\n# Skill\n\nBody content.\n";
  const serialized = stringifyMarkdownFrontmatter(body, {
    skill_name: "audit_specialist",
    description: "Review: evidence, controls, and recovery.",
    tags: ["security", "governance"],
  });
  const parsed = parseMarkdownFrontmatter(serialized);

  assert.equal(parsed.data.skill_name, "audit_specialist");
  assert.equal(parsed.data.description, "Review: evidence, controls, and recovery.");
  assert.deepEqual(parsed.data.tags, ["security", "governance"]);
  assert.equal(parsed.content, body);
});

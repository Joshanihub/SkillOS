import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  listFiles,
  pruneOrphanedRuntimeFiles,
  registryContentsMatch,
  runRegistryMirror,
} from "./registry-mirror.mjs";

test("registry mirror comparison treats CRLF and LF as equivalent", () => {
  assert.equal(
    registryContentsMatch(Buffer.from("line one\r\nline two\r\n"), Buffer.from("line one\nline two\n")),
    true,
  );
});

test("registry mirror comparison still detects content changes", () => {
  assert.equal(
    registryContentsMatch(Buffer.from("canonical skill content\n"), Buffer.from("different runtime content\n")),
    false,
  );
});

test("pruneOrphanedRuntimeFiles removes extra files and empty directories", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skillos-mirror-test-"));
  try {
    const keepDir = path.join(tempDir, "tier-1");
    const staleDir = path.join(tempDir, "tier-old");
    await fs.mkdir(keepDir, { recursive: true });
    await fs.mkdir(staleDir, { recursive: true });

    await fs.writeFile(path.join(keepDir, "active-skill-v1.0.1.md"), "active");
    await fs.writeFile(path.join(keepDir, "stale-skill-v1.0.0.md"), "stale");
    await fs.writeFile(path.join(staleDir, "abandoned.md"), "abandoned");

    const canonicalFiles = ["tier-1/active-skill-v1.0.1.md"];
    const pruned = await pruneOrphanedRuntimeFiles(canonicalFiles, tempDir);

    assert.equal(pruned.length, 2);
    assert.ok(pruned.includes("tier-1/stale-skill-v1.0.0.md"));
    assert.ok(pruned.includes("tier-old/abandoned.md"));

    const remaining = await listFiles(tempDir);
    assert.deepEqual(remaining, ["tier-1/active-skill-v1.0.1.md"]);

    // staleDir should have been cleaned up because it was left empty
    let staleDirExists = false;
    try {
      await fs.stat(staleDir);
      staleDirExists = true;
    } catch {
      staleDirExists = false;
    }
    assert.equal(staleDirExists, false, "empty subdirectories should be pruned");
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("runRegistryMirror with --sync autonomously synchronizes and prunes", async () => {
  const canonicalTemp = await fs.mkdtemp(path.join(os.tmpdir(), "skillos-canon-"));
  const runtimeTemp = await fs.mkdtemp(path.join(os.tmpdir(), "skillos-runt-"));
  try {
    // Canonical has skill A and B v1.0.1
    await fs.mkdir(path.join(canonicalTemp, "tier-1"), { recursive: true });
    await fs.writeFile(path.join(canonicalTemp, "tier-1", "skill-a.md"), "content A");
    await fs.writeFile(path.join(canonicalTemp, "tier-1", "skill-b-v1.0.1.md"), "content B v1.0.1");

    // Runtime has skill A (stale content), skill B v1.0.0 (orphaned), and extra skill C
    await fs.mkdir(path.join(runtimeTemp, "tier-1"), { recursive: true });
    await fs.writeFile(path.join(runtimeTemp, "tier-1", "skill-a.md"), "old content A");
    await fs.writeFile(path.join(runtimeTemp, "tier-1", "skill-b-v1.0.0.md"), "content B v1.0.0");
    await fs.writeFile(path.join(runtimeTemp, "tier-1", "skill-c.md"), "extra C");

    // Run mirror with --sync
    await runRegistryMirror(["--sync"], {
      canonicalDir: canonicalTemp,
      runtimeDir: runtimeTemp,
    });

    const canonicalFiles = await listFiles(canonicalTemp);
    const runtimeFiles = await listFiles(runtimeTemp);
    assert.deepEqual(runtimeFiles, canonicalFiles);

    const syncedA = await fs.readFile(path.join(runtimeTemp, "tier-1", "skill-a.md"), "utf8");
    assert.equal(syncedA, "content A");
  } finally {
    await fs.rm(canonicalTemp, { recursive: true, force: true });
    await fs.rm(runtimeTemp, { recursive: true, force: true });
  }
});


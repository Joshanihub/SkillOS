import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const registryDirectory = path.join(repositoryRoot, "registry");
const manifestPath = path.join(registryDirectory, "skill-integrity-manifest.json");
const shouldSync = process.argv.includes("--sync");
const shouldCheck = process.argv.includes("--check");

function normalizeSource(source) {
  return source.replace(/\r\n?/g, "\n");
}

function digest(source) {
  return createHash("sha256").update(normalizeSource(source), "utf8").digest("hex");
}

async function listMarkdownFiles(directory, relativeDirectory = "") {
  const entries = await readdir(path.join(directory, relativeDirectory), { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.posix.join(relativeDirectory.replaceAll(path.sep, "/"), entry.name);
    if (entry.isDirectory()) return listMarkdownFiles(directory, relativePath);
    if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") return [relativePath];
    return [];
  }));
  return nested.flat().sort();
}

if (shouldSync === shouldCheck) {
  console.error("Usage: node platform/scripts/registry-integrity.mjs --check|--sync");
  process.exitCode = 2;
} else {
  const skillFiles = (await listMarkdownFiles(registryDirectory)).filter((file) =>
    /^tier-[0-4]\//.test(file) || /^archive\/tier-[0-4]\//.test(file)
  );
  const currentFiles = {};
  for (const relativePath of skillFiles) {
    currentFiles[relativePath] = digest(await readFile(path.join(registryDirectory, relativePath), "utf8"));
  }

  const manifest = {
    schemaVersion: 1,
    algorithm: "sha256-normalized-utf8-lf",
    files: currentFiles,
  };

  if (shouldSync) {
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    console.log(`Wrote integrity entries for ${skillFiles.length} registry skills.`);
  } else {
    try {
      const committed = JSON.parse(await readFile(manifestPath, "utf8"));
      const actualEntries = committed?.files;
      const expectedPaths = Object.keys(currentFiles);
      const committedPaths = actualEntries && typeof actualEntries === "object" && !Array.isArray(actualEntries)
        ? Object.keys(actualEntries).sort()
        : [];
      const missing = expectedPaths.filter((file) => actualEntries?.[file] !== currentFiles[file]);
      const removed = committedPaths.filter((file) => !(file in currentFiles));
      if (committed?.schemaVersion !== 1 || committed?.algorithm !== "sha256-normalized-utf8-lf" || missing.length || removed.length) {
        console.error(`Registry integrity check failed. Changed or missing: ${missing.length}; no longer present: ${removed.length}.`);
        for (const file of missing) console.error(`  changed/missing: ${file}`);
        for (const file of removed) console.error(`  removed: ${file}`);
        process.exitCode = 1;
      } else {
        console.log(`Registry source matches committed integrity manifest (${expectedPaths.length} skills).`);
      }
    } catch (error) {
      console.error(`Registry integrity check failed: ${error instanceof Error ? error.message : "manifest unavailable"}`);
      process.exitCode = 1;
    }
  }
}

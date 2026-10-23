import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const canonicalRegistryDirectory = path.join(repositoryRoot, "registry");
const runtimeRegistryDirectory = path.join(repositoryRoot, "runtime", "registry");
const shouldSync = process.argv.includes("--sync");
const shouldCheck = process.argv.includes("--check");

if (shouldSync === shouldCheck) {
  console.error("Usage: node platform/scripts/registry-mirror.mjs --check|--sync");
  process.exitCode = 2;
} else {
  const listFiles = async (directory, relativeDirectory = "") => {
    const entries = await readdir(path.join(directory, relativeDirectory), { withFileTypes: true });
    const nested = await Promise.all(entries.map(async (entry) => {
      const relativePath = path.posix.join(relativeDirectory.replaceAll(path.sep, "/"), entry.name);
      if (entry.isDirectory()) return listFiles(directory, relativePath);
      if (entry.isFile()) return [relativePath];
      return [];
    }));
    return nested.flat().sort();
  };

  const canonicalFiles = await listFiles(canonicalRegistryDirectory);
  const runtimeFiles = await listFiles(runtimeRegistryDirectory);
  const canonicalSet = new Set(canonicalFiles);
  const runtimeSet = new Set(runtimeFiles);
  const missingInRuntime = canonicalFiles.filter((relativePath) => !runtimeSet.has(relativePath));
  const extraInRuntime = runtimeFiles.filter((relativePath) => !canonicalSet.has(relativePath));
  const differingFiles = [];

  for (const relativePath of canonicalFiles) {
    if (!runtimeSet.has(relativePath)) continue;
    const canonicalContent = await readFile(path.join(canonicalRegistryDirectory, relativePath));
    const runtimeContent = await readFile(path.join(runtimeRegistryDirectory, relativePath));
    if (!canonicalContent.equals(runtimeContent)) differingFiles.push(relativePath);
  }

  let remainingMismatches = [...missingInRuntime, ...differingFiles];
  let remainingRuntimeOnly = extraInRuntime;

  if (shouldSync) {
    for (const relativePath of [...missingInRuntime, ...differingFiles]) {
      const canonicalContent = await readFile(path.join(canonicalRegistryDirectory, relativePath));
      const runtimePath = path.join(runtimeRegistryDirectory, relativePath);
      await mkdir(path.dirname(runtimePath), { recursive: true });
      await writeFile(runtimePath, canonicalContent);
    }
    console.log(`Copied ${missingInRuntime.length + differingFiles.length} canonical registry files into the runtime package.`);

    const syncedRuntimeFiles = await listFiles(runtimeRegistryDirectory);
    const syncedRuntimeSet = new Set(syncedRuntimeFiles);
    remainingMismatches = [];
    remainingRuntimeOnly = syncedRuntimeFiles.filter((relativePath) => !canonicalSet.has(relativePath));
    for (const relativePath of canonicalFiles) {
      if (!syncedRuntimeSet.has(relativePath)) {
        remainingMismatches.push(relativePath);
        continue;
      }
      const canonicalContent = await readFile(path.join(canonicalRegistryDirectory, relativePath));
      const runtimeContent = await readFile(path.join(runtimeRegistryDirectory, relativePath));
      if (!canonicalContent.equals(runtimeContent)) remainingMismatches.push(relativePath);
    }
  }

  if (remainingMismatches.length > 0 || remainingRuntimeOnly.length > 0) {
    if (remainingMismatches.length > 0) {
      console.error(`Missing or different runtime files (${remainingMismatches.length}):\n${remainingMismatches.join("\n")}`);
    }
    if (remainingRuntimeOnly.length > 0) {
      console.error(`Runtime-only files (${remainingRuntimeOnly.length}); remove or move them explicitly before syncing:\n${remainingRuntimeOnly.join("\n")}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`Registry mirror matches canonical source (${canonicalFiles.length} files).`);
  }
}

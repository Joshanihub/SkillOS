import { readdir, readFile, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const canonicalRegistryDirectory = path.join(repositoryRoot, "registry");
const runtimeRegistryDirectory = path.join(repositoryRoot, "runtime", "registry");
const SYNC_FLAG = "--sync";
const CHECK_FLAG = "--check";

/** Compare text artifacts independently of the checkout's CRLF/LF convention. */
export function registryContentsMatch(canonicalContent, runtimeContent) {
  const normalizeLineEndings = (content) => content.toString("utf8").replace(/\r\n?/g, "\n");
  return normalizeLineEndings(canonicalContent) === normalizeLineEndings(runtimeContent);
}

export async function listFiles(directory, relativeDirectory = "") {
  let entries;
  try {
    entries = await readdir(path.join(directory, relativeDirectory), { withFileTypes: true });
  } catch {
    return [];
  }
  const nested = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.posix.join(relativeDirectory.replaceAll(path.sep, "/"), entry.name);
    if (entry.isDirectory()) return listFiles(directory, relativePath);
    if (entry.isFile()) return [relativePath];
    return [];
  }));
  return nested.flat().sort();
}

/** Recursively remove empty directories left behind after pruning files. */
export async function pruneEmptyDirectories(directory, rootDirectory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      await pruneEmptyDirectories(path.join(directory, entry.name), rootDirectory);
    }
  }
  if (path.resolve(directory) !== path.resolve(rootDirectory)) {
    try {
      const remaining = await readdir(directory);
      if (remaining.length === 0) {
        await rm(directory, { recursive: true, force: true });
      }
    } catch {
      // Ignore if directory cannot be removed
    }
  }
}

/** Prunes files from runtimeDirectory that do not exist in canonicalFiles. */
export async function pruneOrphanedRuntimeFiles(canonicalFiles, runtimeDirectory) {
  const canonicalSet = new Set(canonicalFiles);
  const runtimeFiles = await listFiles(runtimeDirectory);
  const extraInRuntime = runtimeFiles.filter((relativePath) => !canonicalSet.has(relativePath));
  const resolvedRuntimeRoot = path.resolve(runtimeDirectory);
  const pruned = [];

  for (const relativePath of extraInRuntime) {
    const targetPath = path.resolve(runtimeDirectory, relativePath);
    // Strict directory containment check to prevent path traversal
    if (targetPath.startsWith(resolvedRuntimeRoot + path.sep)) {
      await rm(targetPath, { force: true });
      pruned.push(relativePath);
    }
  }
  await pruneEmptyDirectories(runtimeDirectory, runtimeDirectory);
  return pruned;
}

export async function runRegistryMirror(arguments_, options = {}) {
  const shouldSync = arguments_.includes(SYNC_FLAG);
  const shouldCheck = arguments_.includes(CHECK_FLAG);

  if (shouldSync === shouldCheck) {
    console.error(`Usage: node platform/scripts/registry-mirror.mjs ${CHECK_FLAG}|${SYNC_FLAG}`);
    process.exitCode = 2;
    return;
  }

  const canonicalDir = options.canonicalDir ?? canonicalRegistryDirectory;
  const runtimeDir = options.runtimeDir ?? runtimeRegistryDirectory;

  const canonicalFiles = await listFiles(canonicalDir);
  const runtimeFiles = await listFiles(runtimeDir);
  const canonicalSet = new Set(canonicalFiles);
  const runtimeSet = new Set(runtimeFiles);
  const missingInRuntime = canonicalFiles.filter((relativePath) => !runtimeSet.has(relativePath));
  const extraInRuntime = runtimeFiles.filter((relativePath) => !canonicalSet.has(relativePath));
  const differingFiles = [];

  for (const relativePath of canonicalFiles) {
    if (!runtimeSet.has(relativePath)) continue;
    const canonicalContent = await readFile(path.join(canonicalDir, relativePath));
    const runtimeContent = await readFile(path.join(runtimeDir, relativePath));
    if (!registryContentsMatch(canonicalContent, runtimeContent)) differingFiles.push(relativePath);
  }

  let remainingMismatches = [...missingInRuntime, ...differingFiles];
  let remainingRuntimeOnly = extraInRuntime;

  if (shouldSync) {
    // 1. Prune extra runtime-only files (renamed, removed, or stale version files)
    if (extraInRuntime.length > 0) {
      const pruned = await pruneOrphanedRuntimeFiles(canonicalFiles, runtimeDir);
      console.log(`Pruned ${pruned.length} orphaned runtime-only files.`);
    }

    // 2. Synchronize missing and differing files
    for (const relativePath of [...missingInRuntime, ...differingFiles]) {
      const canonicalContent = await readFile(path.join(canonicalDir, relativePath));
      const runtimePath = path.join(runtimeDir, relativePath);
      await mkdir(path.dirname(runtimePath), { recursive: true });
      await writeFile(runtimePath, canonicalContent);
    }
    console.log(`Copied ${missingInRuntime.length + differingFiles.length} canonical registry files into the runtime package.`);

    // 3. Re-compile pre-indexed skills bundle for canonical and runtime
    if (canonicalDir === canonicalRegistryDirectory && runtimeDir === runtimeRegistryDirectory) {
      try {
        const { writeSkillsBundle } = await import("./build-skill-bundle.mjs");
        await writeSkillsBundle(canonicalDir, true);
      } catch {
        // Fall back gracefully if build-skill-bundle is unavailable
      }
    }

    // 4. Re-verify after sync
    const syncedCanonicalFiles = await listFiles(canonicalDir);
    const syncedRuntimeFiles = await listFiles(runtimeDir);
    const syncedCanonicalSet = new Set(syncedCanonicalFiles);
    const syncedRuntimeSet = new Set(syncedRuntimeFiles);
    remainingMismatches = [];
    remainingRuntimeOnly = syncedRuntimeFiles.filter((relativePath) => !syncedCanonicalSet.has(relativePath));
    for (const relativePath of canonicalFiles) {
      if (!syncedRuntimeSet.has(relativePath)) {
        remainingMismatches.push(relativePath);
        continue;
      }
      const canonicalContent = await readFile(path.join(canonicalDir, relativePath));
      const runtimeContent = await readFile(path.join(runtimeDir, relativePath));
      if (!registryContentsMatch(canonicalContent, runtimeContent)) remainingMismatches.push(relativePath);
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

const invokedScript = process.argv[1];
if (invokedScript && path.resolve(invokedScript) === fileURLToPath(import.meta.url)) {
  await runRegistryMirror(process.argv.slice(2));
}

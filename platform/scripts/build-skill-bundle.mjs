import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const canonicalRegistryDirectory = path.join(repositoryRoot, "registry");
const runtimeRegistryDirectory = path.join(repositoryRoot, "runtime", "registry");

export async function buildSkillsBundle(registryRoot = canonicalRegistryDirectory) {
  const { generateSkillsBundle } = await import("../../runtime/dist/skill-loader.js");
  return generateSkillsBundle(registryRoot);
}

export async function buildPartitionedBundles(registryRoot = canonicalRegistryDirectory) {
  const { generatePartitionedBundles } = await import("../../runtime/dist/skill-loader.js");
  return generatePartitionedBundles(registryRoot);
}

export async function writeSkillsBundle(registryRoot = canonicalRegistryDirectory, alsoSyncToRuntime = true) {
  // 1. Monolithic bundle (backward compatibility)
  const bundle = await buildSkillsBundle(registryRoot);
  const bundleJson = `${JSON.stringify(bundle, null, 2)}\n`;

  const canonicalTarget = path.join(registryRoot, "skills-bundle.json");
  await writeFile(canonicalTarget, bundleJson, "utf8");
  console.log(`Generated pre-compiled monolithic bundle: ${bundle.skillCount} skills (hash: ${bundle.integrityManifestHash.slice(0, 12)}...)`);

  if (alsoSyncToRuntime) {
    const runtimeTarget = path.join(runtimeRegistryDirectory, "skills-bundle.json");
    await mkdir(path.dirname(runtimeTarget), { recursive: true });
    await writeFile(runtimeTarget, bundleJson, "utf8");
  }

  // 2. Partitioned tier bundles (FS-20 memory-bounded serverless fast path)
  const { manifest: bundleManifest, tierBundles } = await buildPartitionedBundles(registryRoot);
  const canonicalBundlesDir = path.join(registryRoot, "bundles");
  await mkdir(canonicalBundlesDir, { recursive: true });

  const runtimeBundlesDir = path.join(runtimeRegistryDirectory, "bundles");
  if (alsoSyncToRuntime) {
    await mkdir(runtimeBundlesDir, { recursive: true });
  }

  // Write bundle manifest
  const manifestJson = `${JSON.stringify(bundleManifest, null, 2)}\n`;
  await writeFile(path.join(canonicalBundlesDir, "bundle-manifest.json"), manifestJson, "utf8");
  if (alsoSyncToRuntime) {
    await writeFile(path.join(runtimeBundlesDir, "bundle-manifest.json"), manifestJson, "utf8");
  }

  // Write each tier bundle
  for (const [tierName, tierBundle] of Object.entries(tierBundles)) {
    const tierJson = `${JSON.stringify(tierBundle, null, 2)}\n`;
    const fileName = `${tierName}.bundle.json`;
    await writeFile(path.join(canonicalBundlesDir, fileName), tierJson, "utf8");
    if (alsoSyncToRuntime) {
      await writeFile(path.join(runtimeBundlesDir, fileName), tierJson, "utf8");
    }
  }

  console.log(`Generated ${Object.keys(tierBundles).length} partitioned tier bundles in registry/bundles/ (${bundleManifest.totalSkills} total skills indexed).`);
  if (alsoSyncToRuntime) {
    console.log(`Synchronized partitioned bundles to runtime package: ${runtimeBundlesDir}`);
  }
}

const invokedScript = process.argv[1];
if (invokedScript && path.resolve(invokedScript) === fileURLToPath(import.meta.url)) {
  await writeSkillsBundle();
}

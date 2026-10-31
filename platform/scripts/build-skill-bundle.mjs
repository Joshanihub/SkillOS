import { writeFile } from "node:fs/promises";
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

export async function writeSkillsBundle(registryRoot = canonicalRegistryDirectory, alsoSyncToRuntime = true) {
  const bundle = await buildSkillsBundle(registryRoot);
  const bundleJson = `${JSON.stringify(bundle, null, 2)}\n`;

  const canonicalTarget = path.join(registryRoot, "skills-bundle.json");
  await writeFile(canonicalTarget, bundleJson, "utf8");
  console.log(`Generated pre-compiled skills bundle: ${bundle.skillCount} skills (manifest hash: ${bundle.integrityManifestHash.slice(0, 12)}...)`);

  if (alsoSyncToRuntime) {
    const runtimeTarget = path.join(runtimeRegistryDirectory, "skills-bundle.json");
    await writeFile(runtimeTarget, bundleJson, "utf8");
    console.log(`Synchronized pre-compiled bundle to runtime package: ${runtimeTarget}`);
  }
}

const invokedScript = process.argv[1];
if (invokedScript && path.resolve(invokedScript) === fileURLToPath(import.meta.url)) {
  await writeSkillsBundle();
}

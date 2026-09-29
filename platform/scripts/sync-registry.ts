import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { PrismaClient } from "@prisma/client";

try { process.loadEnvFile(".env.local"); } catch (_) {}
try { process.loadEnvFile(".env"); } catch (_) {}

const prisma = new PrismaClient({
  datasources: process.env.DIRECT_URL ? { db: { url: process.env.DIRECT_URL } } : undefined,
});
const REGISTRY_DIR = path.join(__dirname, "../../registry");

async function walkDir(dir: string): Promise<string[]> {
  let results: string[] = [];
  const list = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const file of list) {
    const filePath = path.join(dir, file.name);
    if (file.isDirectory()) {
      results = results.concat(await walkDir(filePath));
    } else if (file.name.endsWith(".md")) {
      results.push(filePath);
    }
  }
  return results;
}

async function main() {
  console.log(`Scanning registry directory: ${REGISTRY_DIR}`);
  const files = await walkDir(REGISTRY_DIR);
  
  let synced = 0;
  let errors = 0;
  const filesystemSkillNames = new Set<string>();

  for (const filePath of files) {
    try {
      const fileText = await fs.promises.readFile(filePath, "utf8");
      const { data, content } = matter(fileText);

      if (!data.skill_name) {
        console.warn(`[WARN] Skipping ${filePath} (missing skill_name in frontmatter)`);
        continue;
      }

      filesystemSkillNames.add(data.skill_name);

      // Produce a clean repo-root-relative POSIX path, e.g. "registry/tier-1/skill.md".
      // path.relative() from inside platform/ returns "..\registry\..." on Windows;
      // strip the leading "../" traversal and normalise backslashes.
      const rawRelative = path.relative(process.cwd(), filePath);
      const normalizedFilePath = rawRelative
        .replace(/^(?:\.\.[/\\])+/, "")   // strip leading ../ or ..\
        .replace(/\\/g, "/");              // backslash → forward slash

      await prisma.skill.upsert({
        where: { skillName: data.skill_name },
        update: {
          displayName: data.display_name || data.skill_name,
          version: data.version?.toString() || "1.0.0",
          status: data.status || "experimental",
          domain: data.domain || "General",
          tier: typeof data.tier === "number" ? data.tier : parseInt(data.tier) || 1,
          accessLevel: data.access_level || "ordinary",
          license: data.license || "Apache-2.0",
          filePath: normalizedFilePath,
          content: fileText,
          verticalTags: Array.isArray(data.tags) ? data.tags.join(",") : (data.tags || "")
        },
        create: {
          skillName: data.skill_name,
          displayName: data.display_name || data.skill_name,
          version: data.version?.toString() || "1.0.0",
          status: data.status || "experimental",
          domain: data.domain || "General",
          tier: typeof data.tier === "number" ? data.tier : parseInt(data.tier) || 1,
          accessLevel: data.access_level || "ordinary",
          license: data.license || "Apache-2.0",
          filePath: normalizedFilePath,
          content: fileText,
          verticalTags: Array.isArray(data.tags) ? data.tags.join(",") : (data.tags || "")
        }
      });
      synced++;
    } catch (err) {
      console.error(`[ERROR] Failed to process ${filePath}:`, err);
      errors++;
    }
  }

  // Find and remove stale database records not present in filesystem
  const dbSkills = await prisma.skill.findMany({ select: { id: true, skillName: true, filePath: true } });
  let removed = 0;

  for (const dbSkill of dbSkills) {
    if (!filesystemSkillNames.has(dbSkill.skillName)) {
      if (dbSkill.filePath.startsWith("mcp-submissions/")) {
        console.log(`[CLEANUP] Preserving approved MCP submission: ${dbSkill.skillName}`);
        continue;
      }
      console.log(`[CLEANUP] Removing stale skill record: ${dbSkill.skillName}`);
      await prisma.$transaction([
        prisma.contribution.updateMany({ where: { skillId: dbSkill.id }, data: { skillId: null } }),
        prisma.validationResult.deleteMany({ where: { skillId: dbSkill.id } }),
        prisma.rating.deleteMany({ where: { skillId: dbSkill.id } }),
        prisma.skill.delete({ where: { id: dbSkill.id } }),
      ]);
      removed++;
    }
  }

  console.log(`\nRegistry Sync Complete!`);
  console.log(`✅ Synced: ${synced}`);
  console.log(`🗑️ Removed: ${removed}`);
  if (errors > 0) console.log(`❌ Errors: ${errors}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });

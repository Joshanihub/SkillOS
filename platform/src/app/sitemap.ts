import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";

const BASE = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";

function url(path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] = "weekly"): MetadataRoute.Sitemap[number] {
  return { url: `${BASE}${path}`, lastModified: new Date(), changeFrequency, priority };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static public routes
  const staticRoutes: MetadataRoute.Sitemap = [
    url("/",               1.0, "daily"),
    url("/skills",         0.9, "daily"),
    url("/community",      0.8, "weekly"),
    url("/pricing",        0.8, "weekly"),
    url("/docs",           0.8, "weekly"),
    url("/docs/getting-started", 0.7, "weekly"),
    url("/contribute",     0.7, "weekly"),
    url("/changelog",      0.7, "weekly"),
    url("/deployments",    0.6, "weekly"),
    url("/marketplace",    0.6, "weekly"),
    url("/connectors",     0.5, "monthly"),
    url("/governance",     0.5, "monthly"),
    url("/terms",          0.4, "monthly"),
    url("/privacy",        0.4, "monthly"),
  ];

  // Dynamic skill pages
  let skillRoutes: MetadataRoute.Sitemap = [];
  try {
    const skills = await prisma.skill.findMany({
      where: { status: "approved" },
      select: { skillName: true, updatedAt: true },
      take: 500,
    });
    skillRoutes = skills.map((skill) => ({
      url: `${BASE}/skills/${skill.skillName.replace(/_/g, "-")}`,
      lastModified: skill.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch {
    // If the DB is unavailable at build time, emit static routes only
    process.stderr.write("[sitemap] skill route generation unavailable — skipping dynamic entries\n");
  }

  return [...staticRoutes, ...skillRoutes];
}

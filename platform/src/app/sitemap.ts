import type { MetadataRoute } from "next";
import { localReplica } from "@/lib/local-replica/embedded-catalog-replica";

const BASE = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";

function url(path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] = "weekly"): MetadataRoute.Sitemap[number] {
  return { url: `${BASE}${path}`, lastModified: new Date(), changeFrequency, priority };
}

// FS-26: Sitemap is cached by Next.js CDN layer. Revalidate every hour.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static public routes
  const staticRoutes: MetadataRoute.Sitemap = [
    url("/", 1.0, "daily"),
    url("/skills", 0.9, "daily"),
    url("/community", 0.8, "weekly"),
    url("/pricing", 0.8, "weekly"),
    url("/docs", 0.8, "weekly"),
    url("/docs/getting-started", 0.7, "weekly"),
    url("/contribute", 0.7, "weekly"),
    url("/changelog", 0.7, "weekly"),
    url("/deployments", 0.6, "weekly"),
    url("/marketplace", 0.6, "weekly"),
    url("/connectors", 0.5, "monthly"),
    url("/governance", 0.5, "monthly"),
    url("/terms", 0.4, "monthly"),
    url("/privacy", 0.4, "monthly"),
  ];

  // Dynamic skill pages — served from warm local replica, zero Neon queries
  let skillRoutes: MetadataRoute.Sitemap = [];
  try {
    const skills = await localReplica.getSkills({ allowNetworkFallback: false });
    skillRoutes = skills
      .filter((skill) => skill.status !== "deprecated")
      .slice(0, 500)
      .map((skill) => ({
        url: `${BASE}/skills/${skill.slug}`,
        lastModified: new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
  } catch {
    // If replica is cold and filesystem unavailable, emit static routes only
    console.error("[sitemap] skill route generation unavailable — skipping dynamic entries\n");
  }

  return [...staticRoutes, ...skillRoutes];
}

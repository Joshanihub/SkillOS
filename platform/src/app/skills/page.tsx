import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import { SkillCard } from "@/components/SkillCard";
import { SkillSearch } from "@/components/SkillSearch";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Skill Registry",
  description: "Browse and discover AI skills for SkillOS.",
};

export default async function SkillsPage(
  props: {
    searchParams?: Promise<{ q?: string; tier?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const q = searchParams?.q || "";
  const tier = searchParams?.tier ? parseInt(searchParams.tier, 10) : undefined;

  const skills = await prisma.skill.findMany({
    where: {
      AND: [
        { featureFlag: true }, // Only show public skills
        tier ? { tier } : {},
        q ? {
          OR: [
            { skillName: { contains: q } },
            { displayName: { contains: q } },
            { domain: { contains: q } },
          ],
        } : {},
      ],
    },
    orderBy: [
      { featured: "desc" },
      { tier: "asc" },
      { displayName: "asc" },
    ],
  });

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "4rem 2rem" }}>
      <header style={{ marginBottom: "3rem" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "3rem", fontWeight: 400, margin: "0 0 1rem 0", color: "var(--text-primary)" }}>
          Skill Registry
        </h1>
        <p style={{ fontSize: "1.25rem", color: "var(--text-secondary)", margin: 0, maxWidth: "600px" }}>
          Discover and browse the official registry of model-agnostic, tier-graded AI skills for SkillOS.
        </p>
      </header>

      <SkillSearch />

      {skills.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 0", color: "var(--text-tertiary)" }}>
          <p style={{ fontSize: "1.25rem" }}>No skills found matching your criteria.</p>
        </div>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: "1.5rem",
        }}>
          {skills.map((skill) => (
            <SkillCard key={skill.id} skill={skill} />
          ))}
        </div>
      )}
    </div>
  );
}

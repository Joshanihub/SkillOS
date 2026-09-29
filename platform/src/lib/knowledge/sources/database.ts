import type { KnowledgeItem, KnowledgeQueryOptions, KnowledgeSource } from "../types";

export class DatabaseKnowledgeSource implements KnowledgeSource {
  public readonly id = "SkillOS Labs Inc-prisma-db";
  public readonly name = "SkillOS Labs Inc Structured Database";
  public readonly type = "database";
  public readonly description = "Internal relational data: skills, connectors, audit trails, and execution records.";
  public readonly authorityScore = 98;

  isEnabled(): boolean {
    return Boolean(process.env.DATABASE_URL);
  }

  async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    const limit = options?.maxResults ?? 5;
    const retrievedAt = new Date().toISOString();

    try {
      const { prisma } = await import("../../prisma");
      if (!prisma?.skill) return [];

      const skills = await prisma.skill.findMany({
        where: {
          OR: [
            { skillName: { contains: query } },
            { displayName: { contains: query } },
            { domain: { contains: query } },
          ],
        },
        take: limit,
      });

      return skills.map((s) => ({
        id: `db-skill-${s.id}`,
        sourceId: this.id,
        sourceType: "database",
        title: `Skill Record: ${s.displayName} (${s.skillName})`,
        content: `Tier ${s.tier} skill in domain "${s.domain}". Status: ${s.status}. Access level: ${s.accessLevel}. License: ${s.license}. Description summary: ${s.content.slice(0, 300)}...`,
        authorityScore: this.authorityScore,
        retrievedAt,
        metadata: { tier: s.tier, status: s.status, domain: s.domain },
      }));
    } catch {
      return [];
    }
  }
}

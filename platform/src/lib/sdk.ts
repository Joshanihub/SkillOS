/**
 * SkillOS Client SDK for TypeScript / Node.js
 *
 * Lightweight programmatic SDK client for interacting with SkillOS Platform & MCP Runtime.
 */
import { prisma } from "./prisma";

export interface SkillOSClientOptions {
  apiKey?: string;
  baseUrl?: string;
  region?: "eu-west-1" | "africa-nairobi" | "us-east-1" | "global";
}

export interface ActivateSkillOptions {
  skillName: string;
  version?: string;
  temperatureMode?: "conservative" | "balanced" | "creative";
  accessLevel?: "ordinary" | "premium" | "enterprise_only";
}

export interface SkillActivationResponse {
  skillName: string;
  version: string;
  systemPrompt: string;
  allowed: boolean;
  region: string;
}

export class SkillOSClient {
  private apiKey?: string;
  private baseUrl: string;
  private region: string;

  constructor(options: SkillOSClientOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.SKILLOS_API_KEY;
    this.baseUrl = options.baseUrl ?? "https://skillos.dev";
    this.region = options.region ?? "global";
  }

  /**
   * Activate a skill by name and retrieve the governance system prompt.
   */
  async activateSkill(options: ActivateSkillOptions): Promise<SkillActivationResponse> {
    const normalized = options.skillName.replace(/-/g, "_");
    const hyphenated = options.skillName.replace(/_/g, "-");

    const skill = await prisma.skill.findFirst({
      where: {
        OR: [
          { skillName: options.skillName },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
    });

    if (!skill) {
      throw new Error(`SkillOS Registry Error: Skill '${options.skillName}' not found.`);
    }

    // Track usage
    await prisma.skillActivation.create({
      data: {
        skillName: skill.skillName,
        source: "sdk"
      }
    });

    // Guard: a skill without content cannot be activated.
    // content is nullable in Prisma; returning null as systemPrompt causes a
    // downstream crash in the workflow executor. Throw early with a clear message.
    if (!skill.content) {
      throw new Error(
        `SkillOS Registry Error: Skill '${options.skillName}' exists in the registry ` +
        `but has no content. Sync the registry to populate the content field.`
      );
    }

    return {
      skillName: skill.skillName,
      version: skill.version,
      systemPrompt: skill.content,
      allowed: true,
      region: this.region,
    };
  }

  /**
   * Query project memory records
   */
  async getProjectMemory(userId: string, query?: { category?: string; search?: string }) {
    const records = await prisma.memoryRecord.findMany({
      where: {
        // Return records owned by this user OR globally seeded records (userId: null)
        OR: [
          { userId },
          { userId: null, isSeeded: true },
        ],
        ...(query?.category ? { category: query.category } : {}),
      },
      orderBy: { timestamp: "desc" },
    });

    return records.map((r: any) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      content: r.content,
      region: this.region,
    }));
  }
}

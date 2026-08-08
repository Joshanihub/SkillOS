/**
 * SkillOS Client SDK for TypeScript / Node.js
 *
 * Lightweight programmatic SDK client for interacting with SkillOS Platform & MCP Runtime.
 */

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
    return {
      skillName: options.skillName,
      version: options.version ?? "1.0.0",
      systemPrompt: `# SkillOS Activated: ${options.skillName}\nOperating under SDS v1.1 compliance. Region: ${this.region}`,
      allowed: true,
      region: this.region,
    };
  }

  /**
   * Query project memory records
   */
  async getProjectMemory(query?: { category?: string; search?: string }) {
    return [
      {
        id: "mem_01",
        title: "ADR-001: PostgreSQL with Prisma ORM",
        category: query?.category ?? "adr",
        content: "Decision: Standardize on PostgreSQL with Prisma ORM.",
        region: this.region
      }
    ];
  }
}

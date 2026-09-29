import chalk from "chalk";
import { executeMcpTool, McpTransportMode } from "../mcp-client";

export interface ActivateOptions {
  json?: boolean;
  remote?: string;
  apiKey?: string;
  transport?: McpTransportMode;
  local?: boolean;
}

/**
 * Activates a skill via the SkillOS Labs Inc MCP subsystem.
 *
 * Supports:
 * - Persistent stdio transport to local runtime (--local or --transport stdio)
 * - Persistent SSE transport (--transport sse)
 * - Remote HTTP JSON-RPC gateway (/api/mcp)
 *
 * Prints the full SDS v1.1 system prompt for the AI agent session.
 */
export async function activateCommand(
  skillName: string,
  opts: ActivateOptions
): Promise<void> {
  const transportMode: McpTransportMode = opts.local
    ? "stdio"
    : opts.transport || "auto";

  // Normalize hyphenated input (e.g. "software-architect" -> "software_architect")
  const canonicalName = skillName.trim().replace(/-/g, "_");

  let result;
  try {
    result = await executeMcpTool(
      "activate_skill",
      { skill_name: canonicalName },
      {
        transport: transportMode,
        remoteUrl: opts.remote,
        apiKey: opts.apiKey,
      }
    );

    // If normalized name failed, retry with original name just in case
    if (result.isError && canonicalName !== skillName.trim()) {
      const retryResult = await executeMcpTool(
        "activate_skill",
        { skill_name: skillName.trim() },
        {
          transport: transportMode,
          remoteUrl: opts.remote,
          apiKey: opts.apiKey,
        }
      );
      if (!retryResult.isError) {
        result = retryResult;
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(chalk.red(`\nActivation error: ${msg}\n`));
    process.exit(1);
  }

  if (result.isError) {
    console.error(chalk.red(`\nActivation failed: ${result.content}\n`));
    process.exit(1);
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          skill: canonicalName,
          content: result.content,
          raw: result.raw,
        },
        null,
        2
      )
    );
    return;
  }

  console.log(
    chalk.bold.cyan(`\n✓ Skill activated: ${canonicalName}\n`) +
    chalk.gray("─".repeat(60)) +
    "\n"
  );
  console.log(result.content);
  console.log(chalk.gray("\n" + "─".repeat(60)));
  console.log(
    chalk.bold.green(
      "\nSkill is active. Paste this prompt into your AI session to begin.\n"
    )
  );
}

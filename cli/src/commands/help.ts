/**
 * commands/help.ts
 *
 * Enhanced help command with examples and common workflows
 */

import chalk from "chalk";

// Dynamic import for ESM module
async function getBoxen() {
  const boxen = await import("boxen");
  return boxen.default;
}

export async function displayEnhancedHelp() {
  const boxen = await getBoxen();

  console.log(chalk.bold.cyan("\n📖 SkillOS Labs Inc CLI - Command Reference\n"));

  displayCommandGroup("Getting Started", [
    {
      command: "skillos init",
      description: "Interactive guided setup wizard",
      example: "skillos init",
    },
    {
      command: "skillos install",
      description: "Install MCP for AI clients",
      example: "skillos install --all",
    },
    {
      command: "skillos doctor",
      description: "Diagnose installation issues",
      example: "skillos doctor",
    },
  ]);

  displayCommandGroup("Working with Skills", [
    {
      command: "skillos list",
      description: "Browse available skills",
      example: "skillos list --tier 1 --vertical healthcare",
    },
    {
      command: "skillos inspect <skill>",
      description: "View skill details and capabilities",
      example: "skillos inspect healthcare_specialist",
    },
    {
      command: "skillos activate <skill>",
      description: "Get full skill prompt for use in AI",
      example: "skillos activate software_architect",
    },
    {
      command: "skillos validate <file>",
      description: "Validate SDS skill format",
      example: "skillos validate my-skill.md",
    },
  ]);

  displayCommandGroup("Server & Integration", [
    {
      command: "skillos serve",
      description: "Start MCP server (stdio mode)",
      example: "skillos serve",
    },
    {
      command: "skillos serve --port",
      description: "Start MCP server (HTTP/SSE mode)",
      example: "skillos serve --port 8080",
    },
    {
      command: "skillos connectors",
      description: "Manage external tool connectors",
      example: "skillos connectors list",
    },
  ]);

  await displayCommonWorkflows(boxen);
  displayTroubleshooting();
}

function displayCommandGroup(title: string, commands: Array<{ command: string; description: string; example: string }>) {
  console.log(chalk.bold.white(`${title}:`));
  console.log();

  commands.forEach((cmd) => {
    console.log(chalk.cyan(`  ${cmd.command}`));
    console.log(chalk.gray(`    ${cmd.description}`));
    console.log(chalk.gray(`    Example: `) + chalk.white(cmd.example));
    console.log();
  });
}

async function displayCommonWorkflows(boxen: any) {
  const workflows = boxen(
    chalk.bold("🔄 Common Workflows\n\n") +
    chalk.white("First-time setup:\n") +
    chalk.gray("  $ skillos init\n\n") +
    chalk.white("Browse and activate a skill:\n") +
    chalk.gray("  $ skillos list --tier 1\n") +
    chalk.gray("  $ skillos inspect software_architect\n") +
    chalk.gray("  $ skillos activate software_architect\n\n") +
    chalk.white("Validate custom skill:\n") +
    chalk.gray("  $ skillos validate my-skill.md\n") +
    chalk.gray("  $ skillos validate --strict my-skill.md\n\n") +
    chalk.white("Test deployment configuration:\n") +
    chalk.gray("  $ skillos validate-deployment dcs.json"),
    {
      padding: 1,
      margin: 1,
      borderStyle: "round",
      borderColor: "blue",
    }
  );
  console.log(workflows);
}

function displayTroubleshooting() {
  console.log(chalk.bold.yellow("\n⚠️  Troubleshooting\n"));

  console.log(chalk.white("Command not found:"));
  console.log(chalk.gray("  Run: npm install -g skillos-cli\n"));

  console.log(chalk.white("MCP server not connecting:"));
  console.log(chalk.gray("  1. Run: skillos doctor"));
  console.log(chalk.gray("  2. Check client config in ~/.config/<client>/\n"));

  console.log(chalk.white("Skills not loading:"));
  console.log(chalk.gray("  1. Verify API key: echo $SKILLOS_API_KEY"));
  console.log(chalk.gray("  2. Check network: skillos list\n"));

  console.log(chalk.white("Need more help?"));
  console.log(chalk.cyan("  Documentation: https://docs.skillos.dev"));
  console.log(chalk.cyan("  GitHub Issues: https://github.com/Joshanihub/SkillOS/issues\n"));
}

export function displayCommandExamples(command: string) {
  const examples: Record<string, string[]> = {
    list: [
      "skillos list                          # List all skills",
      "skillos list --tier 1                 # List Tier-1 skills only",
      "skillos list --vertical healthcare    # List healthcare skills",
      "skillos list --json                   # Output as JSON",
    ],
    inspect: [
      "skillos inspect software_architect     # View skill details",
      "skillos inspect healthcare_specialist  # View healthcare skill",
      "skillos inspect --json legal_specialist # JSON output",
    ],
    install: [
      "skillos install                        # Interactive setup",
      "skillos install --all                  # Install for all clients",
      "skillos install --claude               # Claude Desktop only",
      "skillos install --cursor               # Cursor IDE only",
      "skillos install --with-connectors      # Include tool connectors",
    ],
    activate: [
      "skillos activate software_architect    # Get skill prompt",
      "skillos activate --json fintech_specialist # JSON format",
      "skillos activate --local healthcare_specialist # Local mode",
    ],
    validate: [
      "skillos validate my-skill.md           # Validate skill file",
      "skillos validate --strict skill.md     # Strict validation",
      "skillos validate --json skill.md       # JSON output",
    ],
  };

  if (examples[command]) {
    console.log(chalk.bold.cyan(`\n📖 Examples: ${command}\n`));
    examples[command].forEach((ex) => {
      console.log(chalk.gray("  " + ex));
    });
    console.log();
  }
}

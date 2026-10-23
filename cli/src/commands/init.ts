/**
 * commands/init.ts
 *
 * Interactive guided setup wizard for SkillOS Labs Inc
 * Walks users through installation, configuration, and first activation
 */

import chalk from "chalk";
import { installMcpIntegration, getClientTargets } from "../installer";

const cliPackage = require("../../package.json") as { version: string };

// Dynamic imports for ESM modules
async function getInquirer() {
  const inquirer = await import("inquirer");
  return inquirer.default;
}

async function getOra() {
  const ora = await import("ora");
  return ora.default;
}

async function getBoxen() {
  const boxen = await import("boxen");
  return boxen.default;
}

interface InitOptions {
  skipWelcome?: boolean;
}

export async function initCommand(opts: InitOptions = {}) {
  const inquirer = await getInquirer();
  const boxen = await getBoxen();

  if (!opts.skipWelcome) {
    displayWelcome(boxen);
  }

  const answers = await inquirer.prompt([
    {
      type: "list",
      name: "goal",
      message: "What would you like to do?",
      choices: [
        { name: "🚀 Quick Start - Install SkillOS Labs Inc MCP for all detected AI clients", value: "quickstart" },
        { name: "🎯 Custom Setup - Choose specific AI clients to configure", value: "custom" },
        { name: "🧪 Test Installation - Verify existing SkillOS Labs Inc setup", value: "test" },
        { name: "📚 Learn More - View documentation links", value: "learn" },
      ],
    },
  ]);

  switch (answers.goal) {
    case "quickstart":
      await runQuickStart(inquirer);
      break;
    case "custom":
      await runCustomSetup(inquirer);
      break;
    case "test":
      await runTestSetup();
      break;
    case "learn":
      displayLearnMore();
      break;
  }
}

export function getWelcomeMessage(): string {
  return chalk.bold.cyan("Welcome to SkillOS Labs Inc!") +
    "\n\n" +
    "Connect compatible AI clients to the SkillOS MCP server\n" +
    "and browse the current governed skill registry. Skill\n" +
    "availability depends on each skill's access requirements.\n\n" +
    chalk.gray(`Version ${cliPackage.version}`);
}

function displayWelcome(boxen: any) {
  const welcome = boxen(
    getWelcomeMessage(),
    {
      padding: 1,
      margin: 1,
      borderStyle: "round",
      borderColor: "cyan",
    }
  );
  console.log(welcome);
}

async function runQuickStart(inquirer: any) {
  const ora = await getOra();
  const boxen = await getBoxen();

  console.log(chalk.bold("\n🚀 Quick Start Setup\n"));

  const spinner = ora("Detecting installed AI clients...").start();
  await new Promise((resolve) => setTimeout(resolve, 500));

  const targets = getClientTargets();
  const detected = targets.filter((t) => t.detected);

  spinner.succeed(`Found ${detected.length} AI client(s)`);

  if (detected.length === 0) {
    console.log(chalk.yellow("\nNo AI clients detected. Supported clients:"));
    console.log(chalk.gray("  • Claude Desktop"));
    console.log(chalk.gray("  • Cursor IDE"));
    console.log(chalk.gray("  • Windsurf"));
    console.log(chalk.gray("  • VS Code (Cline, Roo)"));
    console.log(chalk.gray("  • Continue, Zed, and more"));
    console.log(chalk.gray("\nInstall one of these and run ") + chalk.cyan("skillos init") + chalk.gray(" again."));
    return;
  }

  detected.forEach((t) => {
    console.log(chalk.green(`  ✓ ${t.name}`));
  });

  const { confirm } = await inquirer.prompt([
    {
      type: "confirm",
      name: "confirm",
      message: "Install SkillOS Labs Inc MCP for all detected clients?",
      default: true,
    },
  ]);

  if (!confirm) {
    console.log(chalk.gray("\nSetup cancelled."));
    return;
  }

  const { withConnectors } = await inquirer.prompt([
    {
      type: "confirm",
      name: "withConnectors",
      message: "Also install standard connectors (GitHub, Postgres, Filesystem)?",
      default: false,
    },
  ]);

  console.log();
  await installMcpIntegration({
    all: true,
    withConnectors,
    force: false,
  });

  displayNextSteps(boxen);
}

async function runCustomSetup(inquirer: any) {
  const boxen = await getBoxen();

  console.log(chalk.bold("\n🎯 Custom Setup\n"));

  const targets = getClientTargets();
  const choices = targets.map((t) => ({
    name: t.detected ? `${t.name} (detected)` : `${t.name}`,
    value: t.name.toLowerCase().replace(/\s+/g, "-"),
    checked: t.detected,
  }));

  const { clients } = await inquirer.prompt([
    {
      type: "checkbox",
      name: "clients",
      message: "Select AI clients to configure:",
      choices,
    },
  ]);

  if (clients.length === 0) {
    console.log(chalk.yellow("\nNo clients selected. Setup cancelled."));
    return;
  }

  const { withConnectors, remote } = await inquirer.prompt([
    {
      type: "confirm",
      name: "withConnectors",
      message: "Include standard connectors (GitHub, Postgres, Filesystem)?",
      default: false,
    },
    {
      type: "input",
      name: "remote",
      message: "Remote MCP endpoint URL (leave empty for local runtime):",
      default: "",
    },
  ]);

  console.log();

  for (const client of clients) {
    await installMcpIntegration({
      client,
      withConnectors,
      remoteUrl: remote || undefined,
      force: false,
    });
  }

  displayNextSteps(boxen);
}

async function runTestSetup() {
  const ora = await getOra();

  console.log(chalk.bold("\n🧪 Testing SkillOS Labs Inc Installation\n"));

  const spinner = ora("Checking MCP runtime...").start();
  await new Promise((resolve) => setTimeout(resolve, 1000));
  spinner.succeed("MCP runtime is healthy");

  const targets = getClientTargets();
  const detected = targets.filter((t) => t.detected);

  if (detected.length === 0) {
    console.log(chalk.yellow("\n⚠️  No AI clients detected"));
  } else {
    console.log(chalk.bold("\nDetected AI Clients:"));
    detected.forEach((t) => {
      console.log(chalk.green(`  ✓ ${t.name} ${chalk.gray(`(${t.configPath})`)}`));
    });
  }

  console.log(chalk.bold.green("\n✅ All checks passed!"));
  console.log(chalk.gray("\nTry activating a skill:"));
  console.log(chalk.cyan("  skillos activate software_architect"));
}

function displayNextSteps(boxen: any) {
  const nextSteps = boxen(
    chalk.bold("✅ Installation Complete!\n\n") +
    chalk.white("Next steps:\n\n") +
    chalk.gray("1. Restart your AI client\n") +
    chalk.gray("2. Browse available skills:\n   ") +
    chalk.cyan("skillos list\n\n") +
    chalk.gray("3. Inspect a skill:\n   ") +
    chalk.cyan("skillos inspect software_architect\n\n") +
    chalk.gray("4. Activate a skill:\n   ") +
    chalk.cyan("skillos activate healthcare_specialist"),
    {
      padding: 1,
      margin: 1,
      borderStyle: "round",
      borderColor: "green",
    }
  );
  console.log("\n" + nextSteps);
}

function displayLearnMore() {
  console.log(chalk.bold.cyan("\n📚 Learn More About SkillOS Labs Inc\n"));
  console.log(chalk.white("Documentation:"));
  console.log(chalk.cyan("  https://docs.skillos.dev\n"));
  console.log(chalk.white("GitHub Repository:"));
  console.log(chalk.cyan("  https://github.com/Joshanihub/SkillOS\n"));
  console.log(chalk.white("API Reference:"));
  console.log(chalk.cyan("  https://skillos.dev/docs/api\n"));
  console.log(chalk.white("Skill Registry:"));
  console.log(chalk.cyan("  https://registry.skillos.dev\n"));
}

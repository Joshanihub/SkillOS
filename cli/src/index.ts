#!/usr/bin/env node
import { Command } from "commander";
import { spawn } from "child_process";
import path from "path";
import chalk from "chalk";
import { installMcpIntegration, testMcpHandshake, getClientTargets } from "./installer";

const program = new Command();
program
  .name("skillos")
  .description("SkillOS Command Line Interface & Automated MCP Connector")
  .version("1.1.0");

program
  .command("serve")
  .description("Start the SkillOS MCP Server via stdio")
  .action(() => {
    console.error(chalk.blue("[SkillOS CLI] Starting MCP Server..."));

    // Check runtime paths
    const runtimeDist = path.resolve(__dirname, "../../runtime/dist/index.js");
    const runtimeTs = path.resolve(__dirname, "../../runtime/src/index.ts");

    let cmd = "node";
    let args = [runtimeDist];

    try {
      const fs = require("fs");
      if (fs.existsSync(runtimeDist)) {
        cmd = "node";
        args = [runtimeDist];
      } else if (fs.existsSync(runtimeTs)) {
        cmd = "npx";
        args = ["tsx", runtimeTs];
      } else {
        cmd = "npx";
        args = ["-y", "skillos-mcp-server"];
      }
    } catch {
      cmd = "npx";
      args = ["-y", "skillos-mcp-server"];
    }

    const child = spawn(cmd, args, {
      stdio: "inherit",
      env: { ...process.env, FORCE_COLOR: "1" },
    });

    child.on("error", (err) => {
      console.error(chalk.red("[SkillOS CLI] Failed to start MCP Server:"), err);
      process.exit(1);
    });

    child.on("exit", (code) => {
      console.error(chalk.yellow(`[SkillOS CLI] MCP Server exited with code ${code}`));
      process.exit(code ?? 1);
    });
  });

program
  .command("activate <skill-name>")
  .description("Activate a skill directly from the CLI")
  .action((skillName) => {
    console.log(chalk.green(`Activating skill: ${skillName}...`));
    console.log(chalk.yellow("Note: CLI activation is currently a stub. Use the platform UI or SDK for full execution."));
  });

program
  .command("install")
  .alias("connect")
  .description("Automatically configure Claude Desktop, Cursor, or your IDE with SkillOS MCP Server & Connectors")
  .option("-c, --claude", "Configure Claude Desktop")
  .option("-u, --cursor", "Configure Cursor IDE")
  .option("-v, --vscode", "Configure VS Code / Cline / Roo")
  .option("-w, --windsurf", "Configure Windsurf")
  .option("-a, --all", "Configure all detected clients", false)
  .option("--with-connectors", "Also configure standard tool connectors (GitHub, Postgres, Filesystem, Memory)", false)
  .option("-r, --remote <url>", "Use a remote MCP HTTP/SSE endpoint (e.g. http://localhost:8080/sse)")
  .option("--dry-run", "Preview changes without writing to config files", false)
  .action(async (opts) => {
    await installMcpIntegration({
      claude: opts.claude,
      cursor: opts.cursor,
      vscode: opts.vscode,
      windsurf: opts.windsurf,
      all: opts.all,
      withConnectors: opts.withConnectors,
      remoteUrl: opts.remote,
      dryRun: opts.dryRun,
    });
  });

program
  .command("doctor")
  .alias("test")
  .description("Diagnose and test the SkillOS MCP Server stdio handshake and detected client installations")
  .action(async () => {
    console.log(chalk.bold.cyan("\n[SkillOS Doctor] Diagnostic Check\n"));

    // Check detected clients
    const targets = getClientTargets();
    console.log(chalk.bold("Detected AI Clients:"));
    for (const t of targets) {
      const status = t.detected ? chalk.green("✔ Installed / Detected") : chalk.gray("○ Not detected");
      console.log(`  ${t.name.padEnd(32)} ${status} ${chalk.gray(`(${t.configPath})`)}`);
    }

    // Check MCP server handshake
    const ok = await testMcpHandshake();
    if (ok) {
      console.log(chalk.bold.green("\nAll checks passed! SkillOS MCP Server is healthy and ready for connections.\n"));
    } else {
      console.log(chalk.bold.red("\nHandshake check failed. Check runtime build or logs above.\n"));
      process.exit(1);
    }
  });

program.parse();
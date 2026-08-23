#!/usr/bin/env node
import { Command } from "commander";
import { spawn } from "child_process";
import path from "path";
import chalk from "chalk";

const program = new Command();
program
  .name("skillos")
  .description("SkillOS Command Line Interface")
  .version("1.0.0");

program
  .command("serve")
  .description("Start the SkillOS MCP Server via stdio")
  .action(() => {
    console.error(chalk.blue("[SkillOS CLI] Starting MCP Server..."));
    
    // The MCP runtime is in the adjacent 'runtime' package
    const runtimePath = path.resolve(__dirname, "../../runtime/src/index.ts");
    
    const child = spawn("npx", ["tsx", runtimePath], {
      stdio: "inherit",
      env: { ...process.env, FORCE_COLOR: "1" }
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

program.parse();
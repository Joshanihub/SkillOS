import fs from "fs";
import path from "path";
import os from "os";
import chalk from "chalk";

export interface InstallOptions {
  claude?: boolean;
  cursor?: boolean;
  all?: boolean;
  serverPath?: string;
  remoteUrl?: string;
}

function getClaudeConfigPath(): string {
  const platform = os.platform();
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Claude", "claude_desktop_config.json");
  } else if (platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  } else {
    return path.join(os.homedir(), ".config", "Claude", "claude_desktop_config.json");
  }
}

function getCursorConfigPath(): string {
  return path.resolve(process.cwd(), ".cursor", "mcp.json");
}

function resolveMcpServerEntry(options: InstallOptions) {
  if (options.remoteUrl) {
    return {
      url: options.remoteUrl,
      headers: {
        Authorization: "Bearer ${MCP_AUTH_TOKEN}",
      },
    };
  }

  // Determine local runtime path
  const runtimeDistPath = path.resolve(__dirname, "../../runtime/dist/index.js");
  const fallbackRuntimePath = path.resolve(__dirname, "../../runtime/src/index.ts");
  const chosenPath = fs.existsSync(runtimeDistPath)
    ? runtimeDistPath
    : fs.existsSync(fallbackRuntimePath)
    ? fallbackRuntimePath
    : runtimeDistPath;

  const isTs = chosenPath.endsWith(".ts");
  return {
    command: isTs ? "npx" : "node",
    args: isTs ? ["tsx", chosenPath] : [chosenPath],
  };
}

export async function installMcpIntegration(options: InstallOptions): Promise<void> {
  console.log(chalk.bold.cyan("\n[SkillOS] Automatic MCP Installer\n"));

  const targetClaude = options.claude || options.all || (!options.cursor && !options.claude);
  const targetCursor = options.cursor || options.all;
  const mcpEntry = resolveMcpServerEntry(options);

  let successCount = 0;

  // 1. Claude Desktop
  if (targetClaude) {
    const claudePath = getClaudeConfigPath();
    const claudeDir = path.dirname(claudePath);

    try {
      if (!fs.existsSync(claudeDir)) {
        fs.mkdirSync(claudeDir, { recursive: true });
      }

      let config: { mcpServers?: Record<string, unknown> } = {};
      if (fs.existsSync(claudePath)) {
        try {
          const raw = fs.readFileSync(claudePath, "utf-8");
          config = JSON.parse(raw);
          // Create backup
          fs.writeFileSync(`${claudePath}.bak`, raw, "utf-8");
        } catch {
          config = {};
        }
      }

      if (!config.mcpServers || typeof config.mcpServers !== "object") {
        config.mcpServers = {};
      }

      config.mcpServers["skillos"] = mcpEntry;

      fs.writeFileSync(claudePath, JSON.stringify(config, null, 2), "utf-8");
      console.log(chalk.green("✔ Successfully configured Claude Desktop!"));
      console.log(chalk.gray(`  Path: ${claudePath}`));
      successCount++;
    } catch (err) {
      console.error(chalk.red("✖ Failed to configure Claude Desktop:"), err instanceof Error ? err.message : err);
    }
  }

  // 2. Cursor IDE
  if (targetCursor) {
    const cursorPath = getCursorConfigPath();
    const cursorDir = path.dirname(cursorPath);

    try {
      if (!fs.existsSync(cursorDir)) {
        fs.mkdirSync(cursorDir, { recursive: true });
      }

      let config: { mcpServers?: Record<string, unknown> } = {};
      if (fs.existsSync(cursorPath)) {
        try {
          const raw = fs.readFileSync(cursorPath, "utf-8");
          config = JSON.parse(raw);
        } catch {
          config = {};
        }
      }

      if (!config.mcpServers || typeof config.mcpServers !== "object") {
        config.mcpServers = {};
      }

      config.mcpServers["skillos"] = mcpEntry;

      fs.writeFileSync(cursorPath, JSON.stringify(config, null, 2), "utf-8");
      console.log(chalk.green("✔ Successfully configured Cursor IDE (.cursor/mcp.json)!"));
      console.log(chalk.gray(`  Path: ${cursorPath}`));
      successCount++;
    } catch (err) {
      console.error(chalk.red("✖ Failed to configure Cursor IDE:"), err instanceof Error ? err.message : err);
    }
  }

  if (successCount > 0) {
    console.log(chalk.bold.green("\nIntegration Complete! 🎉"));
    console.log(chalk.white("Next steps:"));
    if (targetClaude) {
      console.log(chalk.yellow("  1. Restart Claude Desktop"));
      console.log(chalk.yellow("  2. Click the 🔨 icon in Claude to verify all 28 SkillOS tools are active."));
    }
    if (targetCursor) {
      console.log(chalk.yellow("  3. In Cursor, open the Composer/Chat to use SkillOS tools."));
    }
    console.log();
  } else {
    console.log(chalk.red("\nNo integrations were installed. Check permissions or run with explicit flags.\n"));
  }
}

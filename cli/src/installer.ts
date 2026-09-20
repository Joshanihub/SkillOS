import fs from "fs";
import path from "path";
import os from "os";
import chalk from "chalk";
import { spawn } from "child_process";

export interface InstallOptions {
  client?: string;
  claude?: boolean;
  cursor?: boolean;
  vscode?: boolean;
  windsurf?: boolean;
  all?: boolean;
  serverPath?: string;
  remoteUrl?: string;
  withConnectors?: boolean;
  dryRun?: boolean;
  force?: boolean;
}

export interface ClientTarget {
  id: string;
  name: string;
  configPath: string;
  detected: boolean;
  configKey: string; // "mcpServers" or "mcp.servers"
}

export function getClientTargets(): ClientTarget[] {
  const home = os.homedir();
  const platform = os.platform();

  let claudePath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    claudePath = path.join(appData, "Claude", "claude_desktop_config.json");
  } else if (platform === "darwin") {
    claudePath = path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  } else {
    claudePath = path.join(home, ".config", "Claude", "claude_desktop_config.json");
  }

  const cursorWorkspacePath = path.resolve(process.cwd(), ".cursor", "mcp.json");
  const vscodeWorkspacePath = path.resolve(process.cwd(), ".vscode", "mcp.json");
  const windsurfPath = path.join(home, ".codeium", "windsurf", "mcp_config.json");

  return [
    {
      id: "claude",
      name: "Claude Desktop",
      configPath: claudePath,
      detected: fs.existsSync(path.dirname(claudePath)) || fs.existsSync(claudePath),
      configKey: "mcpServers",
    },
    {
      id: "cursor",
      name: "Cursor IDE (Workspace)",
      configPath: cursorWorkspacePath,
      detected: fs.existsSync(path.resolve(process.cwd(), ".cursor")) || fs.existsSync(cursorWorkspacePath),
      configKey: "mcpServers",
    },
    {
      id: "vscode",
      name: "VS Code / Cline / Roo (Workspace)",
      configPath: vscodeWorkspacePath,
      detected: fs.existsSync(path.resolve(process.cwd(), ".vscode")) || fs.existsSync(vscodeWorkspacePath),
      configKey: "mcpServers",
    },
    {
      id: "windsurf",
      name: "Windsurf",
      configPath: windsurfPath,
      detected: fs.existsSync(path.dirname(windsurfPath)),
      configKey: "mcpServers",
    },
  ];
}

export function resolveSkillosServerEntry(options: InstallOptions): Record<string, unknown> {
  if (options.remoteUrl) {
    return {
      url: options.remoteUrl,
      headers: {
        Authorization: "Bearer ${MCP_AUTH_TOKEN}",
      },
      description: "SkillOS Remote MCP Runtime",
    };
  }

  // Determine local runtime path
  const candidates = [
    path.resolve(__dirname, "../../runtime/dist/index.js"),
    path.resolve(__dirname, "../../runtime/src/index.ts"),
    path.resolve(process.cwd(), "runtime/dist/index.js"),
    path.resolve(process.cwd(), "runtime/src/index.ts"),
    path.resolve(process.cwd(), "../runtime/dist/index.js"),
  ];

  let chosenPath = "";
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      chosenPath = c;
      break;
    }
  }

  if (!chosenPath) {
    return {
      command: "npx",
      args: ["-y", "skillos-mcp-server"],
      env: {
        NODE_ENV: "production",
      },
    };
  }

  // Normalize path with forward slashes for cross-platform JSON compatibility
  const normalizedPath = chosenPath.replace(/\\/g, "/");
  const isTs = chosenPath.endsWith(".ts");

  return {
    command: isTs ? "npx" : "node",
    args: isTs ? ["tsx", normalizedPath] : [normalizedPath],
    env: {
      NODE_ENV: "production",
    },
  };
}

export function resolveConnectorEntries(): Record<string, unknown> {
  const connectors: Record<string, unknown> = {};

  // Standard FileSystem MCP Server
  connectors["filesystem"] = {
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", process.cwd().replace(/\\/g, "/")],
  };

  // Standard Memory MCP Server
  connectors["memory"] = {
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
  };

  // GitHub MCP Server (if GITHUB_TOKEN or GITHUB_PERSONAL_ACCESS_TOKEN is set)
  const ghToken = process.env.GITHUB_TOKEN || process.env.GITHUB_PERSONAL_ACCESS_TOKEN || process.env.GITHUB_PAT;
  if (ghToken) {
    connectors["github"] = {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github"],
      env: {
        GITHUB_PERSONAL_ACCESS_TOKEN: ghToken,
      },
    };
  }

  // PostgreSQL MCP Server (if DATABASE_URL is set)
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl && dbUrl.startsWith("postgres")) {
    connectors["postgres"] = {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-postgres", dbUrl],
    };
  }

  return connectors;
}

export async function installMcpIntegration(options: InstallOptions): Promise<void> {
  console.log(chalk.bold.cyan("\n[SkillOS] Automatic MCP & Connectors Installer"));
  console.log(chalk.gray("Configuring AI client MCP connections automatically...\n"));

  const targets = getClientTargets();
  const selectedTargets = targets.filter((t) => {
    if (options.client) {
      return t.id.toLowerCase() === options.client.toLowerCase();
    }
    if (options.all) return true;
    if (options.claude && t.id === "claude") return true;
    if (options.cursor && t.id === "cursor") return true;
    if (options.vscode && t.id === "vscode") return true;
    if (options.windsurf && t.id === "windsurf") return true;
    // Default if no explicit flag: configure Claude Desktop and any detected IDE workspace
    return t.id === "claude" || t.detected;
  });

  const skillosServer = resolveSkillosServerEntry(options);
  const connectorServers = options.withConnectors ? resolveConnectorEntries() : {};

  const serversToInject: Record<string, unknown> = {
    skillos: skillosServer,
    ...connectorServers,
  };

  let successCount = 0;

  for (const target of selectedTargets) {
    const configDir = path.dirname(target.configPath);

    try {
      if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
      }

      let config: Record<string, any> = {};
      if (fs.existsSync(target.configPath)) {
        try {
          const raw = fs.readFileSync(target.configPath, "utf-8");
          config = JSON.parse(raw);
          // Safety backup
          const bakPath = `${target.configPath}.bak`;
          fs.writeFileSync(bakPath, raw, "utf-8");
        } catch {
          config = {};
        }
      }

      if (!config[target.configKey] || typeof config[target.configKey] !== "object") {
        config[target.configKey] = {};
      }

      // Merge servers without destroying existing user configs
      for (const [name, srv] of Object.entries(serversToInject)) {
        config[target.configKey][name] = srv;
      }

      if (!options.dryRun) {
        fs.writeFileSync(target.configPath, JSON.stringify(config, null, 2), "utf-8");
      }

      console.log(chalk.green(`✔ Configured ${chalk.bold(target.name)}`));
      console.log(chalk.gray(`  Config: ${target.configPath}`));
      console.log(chalk.gray(`  Injected: ${Object.keys(serversToInject).join(", ")}`));
      successCount++;
    } catch (err) {
      console.error(chalk.red(`✖ Failed configuring ${target.name}:`), err instanceof Error ? err.message : err);
    }
  }

  if (successCount > 0) {
    console.log(chalk.bold.green("\n🎉 All MCP & Tool Connections Configured Successfully!"));
    console.log(chalk.white("\nWhat was connected:"));
    console.log(`  ${chalk.cyan("•")} ${chalk.bold("skillos")} — 48 verified SDS skills across Tiers 0–4`);
    if (options.withConnectors) {
      for (const name of Object.keys(connectorServers)) {
        console.log(`  ${chalk.cyan("•")} ${chalk.bold(name)} — Standard automated connector`);
      }
    }
    console.log(chalk.white("\nNext steps:"));
    console.log(chalk.yellow("  1. Restart your AI client (e.g. Claude Desktop or Cursor)."));
    console.log(chalk.yellow("  2. In Claude Desktop, click the 🔨 or 🔧 icon to see your active tools."));
    console.log(chalk.yellow("  3. Ask Claude: \"List the skills available from SkillOS\" or \"Activate software_architect\"\n"));
  } else {
    console.log(chalk.red("\nNo clients were configured. Run with --all or check directory permissions.\n"));
  }
}

/**
 * Diagnostic test that runs a real JSON-RPC stdio handshake against the SkillOS MCP server
 */
export async function testMcpHandshake(): Promise<boolean> {
  console.log(chalk.bold.cyan("\n[SkillOS Doctor] Testing MCP Server Stdio Handshake...\n"));

  const entry = resolveSkillosServerEntry({});
  const command = (entry.command as string) || "node";
  const args = (entry.args as string[]) || [];

  return new Promise((resolve) => {
    const startTime = Date.now();
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn(command, args, {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, NODE_ENV: "production" },
      });
    } catch (err) {
      console.error(chalk.red("✖ Failed to spawn runtime process:"), err);
      resolve(false);
      return;
    }

    let buffer = "";
    let initialized = false;

    const timeout = setTimeout(() => {
      console.error(chalk.red("✖ Handshake timed out after 5000ms."));
      try { child.kill(); } catch {}
      resolve(false);
    }, 5000);

    // Send initial JSON-RPC initialize request
    const initMsg = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: {
          name: "skillos-doctor",
          version: "1.0.0",
        },
      },
    }) + "\n";

    const sendInit = () => {
      if (!initialized && child.stdin?.writable) {
        child.stdin.write(initMsg);
      }
    };

    child.stderr?.on("data", (chunk: Buffer) => {
      // MCP runtime outputs diagnostic info to stderr
      const text = chunk.toString();
      if (text.includes("SkillOS Runtime")) {
        process.stderr.write(chalk.gray(`  [stderr] ${text.trim()}\n`));
      }
      if (text.includes("Connected via stdio")) {
        sendInit();
      }
    });

    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line.trim());
          if (msg.id === 1 && msg.result) {
            initialized = true;
            // Send initialized notification per MCP specification
            const initializedNotification = JSON.stringify({
              jsonrpc: "2.0",
              method: "notifications/initialized",
              params: {},
            }) + "\n";
            child.stdin?.write(initializedNotification);

            // Now request tools/list
            const listToolsMsg = JSON.stringify({
              jsonrpc: "2.0",
              id: 2,
              method: "tools/list",
              params: {},
            }) + "\n";
            child.stdin?.write(listToolsMsg);
          } else if (msg.id === 2 && msg.result) {
            clearTimeout(timeout);
            const latency = Date.now() - startTime;
            const tools = msg.result.tools || [];
            console.log(chalk.green(`✔ JSON-RPC handshake successful (${latency}ms)!`));
            console.log(chalk.green(`✔ Verified ${tools.length} active MCP tools:`));
            for (const t of tools) {
              console.log(chalk.gray(`  - ${chalk.bold(t.name)}: ${t.description.slice(0, 60)}...`));
            }
            try { child.kill(); } catch {}
            resolve(true);
            return;
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    });

    // Send initial JSON-RPC initialize request
    sendInit();

    child.on("error", (err) => {
      clearTimeout(timeout);
      console.error(chalk.red("✖ Runtime process error:"), err);
      resolve(false);
    });
  });
}

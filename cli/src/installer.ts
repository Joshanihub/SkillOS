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

/**
 * The local runtime may need to load the registry and the Node MCP SDK before
 * it can answer its first JSON-RPC request. Keep the diagnostic bounded, but
 * leave enough time for a cold install or a busy developer machine.
 */
export const MCP_DOCTOR_HANDSHAKE_TIMEOUT_MS = 15_000;

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

function backupPathFor(configPath: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${configPath}.${timestamp}.bak`;
}

export function getClientTargets(): ClientTarget[] {
  const home = os.homedir();
  const platform = os.platform();

  // ── Claude Desktop ────────────────────────────────────────────────────────
  let claudePath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    claudePath = path.join(appData, "Claude", "claude_desktop_config.json");
  } else if (platform === "darwin") {
    claudePath = path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  } else {
    claudePath = path.join(home, ".config", "Claude", "claude_desktop_config.json");
  }

  // ── Antigravity / Gemini CLI (Google DeepMind) ────────────────────────────
  // Uses ~/.gemini/config/mcp_config.json on all platforms
  const antigravityPath = path.join(home, ".gemini", "config", "mcp_config.json");

  // ── Cursor IDE ────────────────────────────────────────────────────────────
  const cursorWorkspacePath = path.resolve(process.cwd(), ".cursor", "mcp.json");
  // Cursor also has a global config
  let cursorGlobalPath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    cursorGlobalPath = path.join(appData, "Cursor", "User", "globalStorage", "cursor.mcp", "mcp.json");
  } else if (platform === "darwin") {
    cursorGlobalPath = path.join(home, "Library", "Application Support", "Cursor", "User", "globalStorage", "cursor.mcp", "mcp.json");
  } else {
    cursorGlobalPath = path.join(home, ".config", "Cursor", "User", "globalStorage", "cursor.mcp", "mcp.json");
  }

  // ── VS Code / Cline / Roo ─────────────────────────────────────────────────
  const vscodeWorkspacePath = path.resolve(process.cwd(), ".vscode", "mcp.json");

  // ── Windsurf (Codeium) ────────────────────────────────────────────────────
  const windsurfPath = path.join(home, ".codeium", "windsurf", "mcp_config.json");

  // ── Zed ───────────────────────────────────────────────────────────────────
  let zedPath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    zedPath = path.join(appData, "Zed", "settings.json");
  } else if (platform === "darwin") {
    zedPath = path.join(home, "Library", "Application Support", "Zed", "settings.json");
  } else {
    zedPath = path.join(home, ".config", "zed", "settings.json");
  }

  // ── Continue.dev ──────────────────────────────────────────────────────────
  const continuePath = path.join(home, ".continue", "config.json");

  // ── Cline (standalone extension) ──────────────────────────────────────────
  // Cline uses the VS Code extension settings — workspace .vscode/mcp.json is shared
  // The global Cline settings live in VS Code globalStorage
  let clinePath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    clinePath = path.join(appData, "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json");
  } else if (platform === "darwin") {
    clinePath = path.join(home, "Library", "Application Support", "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json");
  } else {
    clinePath = path.join(home, ".config", "Code", "User", "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json");
  }

  // ── Warp Terminal ─────────────────────────────────────────────────────────
  let warpPath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    warpPath = path.join(appData, "warp", "mcp_config.json");
  } else if (platform === "darwin") {
    warpPath = path.join(home, ".warp", "mcp_servers.json");
  } else {
    warpPath = path.join(home, ".warp", "mcp_servers.json");
  }

  // ── Amp (Sourcegraph) ─────────────────────────────────────────────────────
  const ampPath = path.join(home, ".amp", "mcp_config.json");

  // ── Goose (Block / Square) ────────────────────────────────────────────────
  let goosePath: string;
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    goosePath = path.join(appData, "goose", "config.yaml");
  } else {
    goosePath = path.join(home, ".config", "goose", "config.yaml");
  }

  return [
    {
      id: "claude",
      name: "Claude Desktop (Anthropic)",
      configPath: claudePath,
      detected: fs.existsSync(path.dirname(claudePath)) || fs.existsSync(claudePath),
      configKey: "mcpServers",
    },
    {
      id: "antigravity",
      name: "Antigravity / Gemini CLI (Google DeepMind)",
      configPath: antigravityPath,
      detected: fs.existsSync(path.dirname(antigravityPath)) || fs.existsSync(antigravityPath),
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
      id: "cursor-global",
      name: "Cursor IDE (Global)",
      configPath: cursorGlobalPath,
      detected: fs.existsSync(path.dirname(cursorGlobalPath)),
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
      name: "Windsurf (Codeium)",
      configPath: windsurfPath,
      detected: fs.existsSync(path.dirname(windsurfPath)),
      configKey: "mcpServers",
    },
    {
      id: "zed",
      name: "Zed Editor",
      configPath: zedPath,
      detected: fs.existsSync(path.dirname(zedPath)),
      configKey: "context_servers",
    },
    {
      id: "continue",
      name: "Continue.dev",
      configPath: continuePath,
      detected: fs.existsSync(path.dirname(continuePath)) || fs.existsSync(continuePath),
      configKey: "mcpServers",
    },
    {
      id: "cline",
      name: "Cline (VS Code Extension)",
      configPath: clinePath,
      detected: fs.existsSync(path.dirname(clinePath)),
      configKey: "mcpServers",
    },
    {
      id: "warp",
      name: "Warp Terminal",
      configPath: warpPath,
      detected: fs.existsSync(path.dirname(warpPath)),
      configKey: "mcpServers",
    },
    {
      id: "amp",
      name: "Amp (Sourcegraph)",
      configPath: ampPath,
      detected: fs.existsSync(path.dirname(ampPath)),
      configKey: "mcpServers",
    },
    {
      id: "goose",
      name: "Goose (Block)",
      configPath: goosePath,
      detected: fs.existsSync(path.dirname(goosePath)),
      configKey: "mcpServers",
    },
  ];
}


export function resolveSkillOSServerEntry(options: InstallOptions): Record<string, unknown> {
  if (options.remoteUrl) {
    return {
      url: options.remoteUrl,
      headers: {
        Authorization: "Bearer ${MCP_AUTH_TOKEN}",
      },
      description: "SkillOS Labs Inc Remote MCP Runtime",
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
  console.log(chalk.bold.cyan("\n[SkillOS Labs Inc] Automatic MCP & Connectors Installer"));
  console.log(chalk.gray("Configuring AI client MCP connections automatically...\n"));

  const targets = getClientTargets();
  const selectedTargets = targets.filter((t) => {
    if (options.client) {
      return t.id.toLowerCase() === options.client.toLowerCase();
    }
    if (options.all) return t.detected;
    if (options.claude && t.id === "claude") return true;
    if (options.cursor && (t.id === "cursor" || t.id === "cursor-global")) return true;
    if (options.vscode && t.id === "vscode") return true;
    if (options.windsurf && t.id === "windsurf") return true;
    // Default if no explicit flag: configure Claude Desktop, Antigravity, and any detected IDE workspace
    return t.id === "claude" || t.id === "antigravity" || t.detected;
  });

  const skillosServer = resolveSkillOSServerEntry(options);
  const connectorServers = options.withConnectors ? resolveConnectorEntries() : {};

  const serversToInject: Record<string, unknown> = {
    skillos: skillosServer,
    ...connectorServers,
  };

  let successCount = 0;

  for (const target of selectedTargets) {
    const configDir = path.dirname(target.configPath);

    try {
      let config: Record<string, unknown> = {};
      let originalConfig: string | null = null;
      if (fs.existsSync(target.configPath)) {
        try {
          originalConfig = fs.readFileSync(target.configPath, "utf-8");
          const parsedConfig: unknown = JSON.parse(originalConfig);
          if (!isRecord(parsedConfig)) {
            throw new Error("configuration root must be a JSON object");
          }
          config = parsedConfig;
        } catch (error) {
          const detail = error instanceof Error ? error.message : "unknown parse error";
          throw new Error(`refusing to modify invalid JSON config (${detail})`);
        }
      }

      if (config[target.configKey] === undefined) {
        config[target.configKey] = {};
      } else if (!isRecord(config[target.configKey])) {
        throw new Error(`refusing to replace non-object '${target.configKey}' configuration`);
      }

      const configuredServers = config[target.configKey] as Record<string, unknown>;
      const entriesToInject = Object.fromEntries(
        Object.entries(serversToInject).filter(([name]) => configuredServers[name] === undefined || options.force),
      );
      const preservedEntries = Object.keys(serversToInject).filter((name) => configuredServers[name] !== undefined && !options.force);
      if (preservedEntries.length > 0) {
        console.log(chalk.yellow(`! ${target.name} already has ${preservedEntries.join(", ")}; use --force to replace existing entries.`));
      }

      if (Object.keys(entriesToInject).length === 0) {
        continue;
      }

      // Merge named servers without deleting unrelated user configuration.
      for (const [name, serverConfig] of Object.entries(entriesToInject)) {
        configuredServers[name] = serverConfig;
      }

      if (options.dryRun) {
        console.log(chalk.cyan(`• Would configure ${chalk.bold(target.name)}`));
        console.log(chalk.gray(`  Config: ${target.configPath}`));
        console.log(chalk.gray(`  Would inject: ${Object.keys(entriesToInject).join(", ")}`));
      } else {
        if (!fs.existsSync(configDir)) {
          fs.mkdirSync(configDir, { recursive: true });
        }
        if (originalConfig !== null) {
          const backupPath = backupPathFor(target.configPath);
          fs.writeFileSync(backupPath, originalConfig, "utf-8");
          console.log(chalk.gray(`  Backup: ${backupPath}`));
        }
        fs.writeFileSync(target.configPath, JSON.stringify(config, null, 2), "utf-8");
        console.log(chalk.green(`✔ Configured ${chalk.bold(target.name)}`));
        console.log(chalk.gray(`  Config: ${target.configPath}`));
        console.log(chalk.gray(`  Injected: ${Object.keys(entriesToInject).join(", ")}`));
      }
      successCount++;
    } catch (err) {
      console.error(chalk.red(`✖ Failed configuring ${target.name}:`), err instanceof Error ? err.message : err);
    }
  }

  if (successCount > 0) {
    console.log(chalk.bold.green("\n✅ SkillOS Labs Inc MCP Configured Successfully!"));
    console.log(chalk.white("\nWhat was connected:"));
    console.log(`  ${chalk.cyan("•")} ${chalk.bold("SkillOS Labs Inc")} — 50 registry definitions across Tiers 0–4`);
    if (options.withConnectors) {
      for (const name of Object.keys(connectorServers)) {
        console.log(`  ${chalk.cyan("•")} ${chalk.bold(name)} — Standard automated connector`);
      }
    }
    console.log(chalk.white("\nSupported clients:"));
    console.log(chalk.gray("  Claude, Antigravity/Gemini CLI, Cursor, VS Code, Windsurf, Zed,"));
    console.log(chalk.gray("  Continue.dev, Cline, Warp, Amp, Goose — use --client <id> or --all"));
    console.log(chalk.white("\nNext steps:"));
    console.log(chalk.yellow("  1. Restart your AI client."));
    console.log(chalk.yellow("  2. Look for the 🔨 tools icon or type: \"List SkillOS Labs Inc skills\""));
    console.log(chalk.yellow("  3. Activate a skill: \"Activate software_architect from SkillOS Labs Inc\"\n"));
  } else {
    console.log(chalk.red("\nNo clients were configured. Run with --all or check directory permissions.\n"));
  }
}

/**
 * Diagnostic test that runs a real JSON-RPC stdio handshake against the SkillOS Labs Inc MCP server
 */
export async function testMcpHandshake(): Promise<boolean> {
  console.log(chalk.bold.cyan("\n[SkillOS Labs Inc Doctor] Testing MCP Server Stdio Handshake...\n"));

  const entry = resolveSkillOSServerEntry({});
  const command = (entry.command as string) || "node";
  const args = (entry.args as string[]) || [];

  return new Promise((resolve) => {
    const startTime = Date.now();
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn(command, args, {
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          ...(isRecord(entry.env)
            ? Object.fromEntries(
              Object.entries(entry.env).filter((candidate): candidate is [string, string] => typeof candidate[1] === "string"),
            )
            : {}),
          NODE_ENV: "production",
        },
      });
    } catch (err) {
      console.error(chalk.red("✖ Failed to spawn runtime process:"), err);
      resolve(false);
      return;
    }

    let buffer = "";
    let initialized = false;
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      console.error(chalk.red(`✖ Handshake timed out after ${MCP_DOCTOR_HANDSHAKE_TIMEOUT_MS}ms.`));
      try { child.kill(); } catch { }
      resolve(false);
    }, MCP_DOCTOR_HANDSHAKE_TIMEOUT_MS);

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
      if (text.includes("SkillOS Labs Inc Runtime")) {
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
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            const latency = Date.now() - startTime;
            const tools = msg.result.tools || [];
            console.log(chalk.green(`✔ JSON-RPC handshake successful (${latency}ms)!`));
            console.log(chalk.green(`✔ Verified ${tools.length} active MCP tools:`));
            for (const t of tools) {
              console.log(chalk.gray(`  - ${chalk.bold(t.name)}: ${t.description.slice(0, 60)}...`));
            }
            try { child.kill(); } catch { }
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
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      console.error(chalk.red("✖ Runtime process error:"), err);
      resolve(false);
    });

    child.on("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      console.error(chalk.red(`✖ Runtime process exited before handshake (code=${code ?? "none"}, signal=${signal ?? "none"}).`));
      resolve(false);
    });
  });
}

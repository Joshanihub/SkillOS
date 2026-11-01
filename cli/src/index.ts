#!/usr/bin/env node
import { Command } from "commander";
import { spawn } from "child_process";
import { readFileSync } from "node:fs";
import path from "path";
import chalk from "chalk";
import { installMcpIntegration, testMcpHandshake, getClientTargets } from "./installer";
import { listSkillsCommand } from "./commands/list";
import { inspectSkillCommand } from "./commands/inspect";
import { validateCommand } from "./commands/validate";
import { connectorsCommand } from "./commands/connectors";
import { validateDeploymentCommand } from "./commands/validate-deployment";
import { activateCommand } from "./commands/activate";
import { initCommand } from "./commands/init";
import { displayEnhancedHelp, displayCommandExamples } from "./commands/help";
import {
  inspectPassportCommand,
  verifyPassportCommand,
  keygenPassportCommand,
  refreshEpochPassportCommand,
  reshareCommitteePassportCommand,
} from "./commands/passport";

const program = new Command();
const cliPackageManifest = JSON.parse(
  readFileSync(path.resolve(__dirname, "../package.json"), "utf8"),
) as { version?: unknown };
if (typeof cliPackageManifest.version !== "string" || !cliPackageManifest.version.trim()) {
  throw new Error("The CLI package manifest must declare a version.");
}

program
  .name("skillos")
  .description("SkillOS Labs Inc Command Line Interface & Automated MCP Connector")
  .version(cliPackageManifest.version)
  .configureHelp({
    subcommandTerm: (cmd) => chalk.cyan(cmd.name()),
  })
  .addHelpText("after", `\n${chalk.gray("Run")} ${chalk.cyan("skillos help")} ${chalk.gray("for detailed documentation and examples")}\n`);

/* ── init ── */
program
  .command("init")
  .description("Interactive guided setup wizard for first-time users")
  .action(async () => {
    await initCommand();
  });

/* ── help ── */
program
  .command("help [command]")
  .description("Display detailed help with examples")
  .action(async (command?: string) => {
    if (command) {
      displayCommandExamples(command);
    } else {
      displayEnhancedHelp();
    }
  });

/* ── install / connect ── */
program
  .command("install")
  .alias("connect")
  .description("Auto-configure AI clients (Claude, Antigravity, Cursor, Windsurf, Zed, etc.) with SkillOS Labs Inc MCP")
  .option("-c, --client <name>", "Target a specific client: claude | antigravity | cursor | cursor-global | vscode | windsurf | zed | continue | cline | warp | amp | goose")
  .option("--claude", "Configure Claude Desktop")
  .option("--cursor", "Configure Cursor IDE")
  .option("--vscode", "Configure VS Code / Cline / Roo")
  .option("--windsurf", "Configure Windsurf")
  .option("-a, --all", "Configure all detected clients", false)
  .option("--with-connectors", "Also configure standard tool connectors (GitHub, Postgres, Filesystem, Memory)", false)
  .option("-r, --remote <url>", "Use a remote MCP HTTP/SSE endpoint (e.g. http://localhost:8080/sse)")
  .option("--dry-run", "Preview changes without writing to config files", false)
  .option("-f, --force", "Overwrite existing SkillOS Labs Inc config without prompting", false)
  .action(async (opts) => {
    await installMcpIntegration({
      client: opts.client,
      claude: opts.claude,
      cursor: opts.cursor,
      vscode: opts.vscode,
      windsurf: opts.windsurf,
      all: opts.all,
      withConnectors: opts.withConnectors,
      remoteUrl: opts.remote,
      dryRun: opts.dryRun,
      force: opts.force,
    });
  });

/* ── list ── */
program
  .command("list")
  .description("Fetch and list skills from the live SkillOS Labs Inc registry")
  .option("-t, --tier <number>", "Filter by SDS tier (0-4)")
  .option("-v, --vertical <name>", "Filter by vertical (e.g. software, healthcare, fintech)")
  .option("--json", "Output results as newline-delimited JSON for scripting", false)
  .option("-r, --remote <url>", "Override registry API endpoint")
  .action(async (opts) => {
    await listSkillsCommand({
      tier: opts.tier,
      vertical: opts.vertical,
      json: opts.json,
      remote: opts.remote,
    });
  });

/* ── inspect ── */
program
  .command("inspect <slug>")
  .description("Inspect the full SDS manifest and component status for a skill by slug")
  .option("--json", "Output manifest as JSON", false)
  .option("-r, --remote <url>", "Override registry API endpoint")
  .action(async (slug, opts) => {
    await inspectSkillCommand(slug, {
      json: opts.json,
      remote: opts.remote,
    });
  });

/* ── validate ── */
program
  .command("validate <path>")
  .description("Check a local SDS YAML or Markdown file against the canonical component, metadata, and tier rules")
  .option("-s, --strict", "Fail on warnings in addition to errors", false)
  .option("--json", "Output results as JSON", false)
  .action(async (filePath, opts) => {
    await validateCommand(filePath, {
      strict: opts.strict,
      json: opts.json,
    });
  });

program
  .command("validate-deployment <path>")
  .description("Validate a DCS v1 JSON or YAML document locally; it never issues a certificate")
  .option("--json", "Output a machine-readable validation report", false)
  .action((filePath, opts) => validateDeploymentCommand(filePath, { json: opts.json }));

/* ── connectors ── */
program
  .command("connectors [action] [slug]")
  .description("Browse the live connector catalog, open dashboard setup, test, or revoke a saved connector credential")
  .action(async (action = "list", slug) => {
    await connectorsCommand(action, slug);
  });

/* ── passport ── */
const passportCmd = program
  .command("passport")
  .description("Inspect, verify, and manage decentralized cryptographic Agent Passports");

passportCmd
  .command("inspect <token>")
  .description("Decode and inspect Agent Passport claims, capabilities, boundaries, and delegation chain")
  .option("--json", "Output parsed claims as JSON", false)
  .action((token, opts) => {
    inspectPassportCommand(token, { json: opts.json });
  });

passportCmd
  .command("verify <token>")
  .description("Verify an Agent Passport token offline (expiration, issuer signature, threshold quorums)")
  .option("-k, --public-key <key>", "Expected issuer Ed25519 public key (hex or SPKI PEM)")
  .option("-a, --audience <aud>", "Expected audience identifier")
  .option("--accumulator-root <root>", "Trusted 32-byte Merkle root for offline status list verification")
  .option("--bls-sig <sig>", "BLS12-381 aggregate signature (48-byte hex)")
  .option("--bls-signers <signers>", "Comma-separated list of BLS12-381 signer public keys (96-byte hex)")
  .option("--dkg-sig <sig>", "BLS12-381 DKG master group signature (48-byte hex)")
  .option("--dkg-group-pk <pk>", "BLS12-381 DKG master group public key (96-byte hex)")
  .option("--dkg-indices <indices>", "Comma-separated list of participating participant indices (e.g. 1,3)")
  .option("--json", "Output verification result as JSON", false)
  .action((token, opts) => {
    verifyPassportCommand(token, {
      publicKey: opts.publicKey,
      audience: opts.audience,
      accumulatorRoot: opts.accumulatorRoot,
      blsSig: opts.blsSig,
      blsSigners: opts.blsSigners,
      dkgSig: opts.dkgSig,
      dkgGroupPk: opts.dkgGroupPk,
      dkgIndices: opts.dkgIndices,
      json: opts.json,
    });
  });

passportCmd
  .command("keygen [type]")
  .description("Generate cryptographic keypairs for Agent Passports (ed25519 | bls | dkg)")
  .option("-t, --threshold <number>", "Threshold quorum count for DKG (default: 2)", (val) => Number(val))
  .option("-n, --total <number>", "Total participants for DKG (default: 3)", (val) => Number(val))
  .option("--json", "Output generated keys as JSON", false)
  .action((type = "ed25519", opts) => {
    keygenPassportCommand(type, {
      threshold: opts.threshold,
      total: opts.total,
      json: opts.json,
    });
  });

passportCmd
  .command("refresh-epoch")
  .description("Rotate threshold secret shares via Proactive Secret Sharing (PSS) without mutating the master group public key")
  .option("-s, --shares <file-or-json>", "Path to shares JSON file or inline JSON string")
  .option("-t, --threshold <number>", "Threshold quorum count (default: 2)", (val) => Number(val))
  .option("-n, --total <number>", "Total participants (default: 3)", (val) => Number(val))
  .option("-e, --epoch <number>", "Current epoch number (default: 1)", (val) => Number(val))
  .option("--json", "Output refreshed shares as JSON", false)
  .action((opts) => {
    refreshEpochPassportCommand({
      shares: opts.shares,
      threshold: opts.threshold,
      total: opts.total,
      epoch: opts.epoch,
      json: opts.json,
    });
  });

passportCmd
  .command("reshare")
  .description("Dynamically reshare swarm committee from (t, n) to (t', n') preserving the invariant master group public key")
  .option("-s, --shares <file-or-json>", "Path to old shares JSON file or inline JSON string")
  .option("--old-threshold <number>", "Old committee threshold count (default: 2)", (val) => Number(val))
  .option("--new-threshold <number>", "New committee threshold count (default: 3)", (val) => Number(val))
  .option("--new-total <number>", "New committee total participants (default: 5)", (val) => Number(val))
  .option("-e, --epoch <number>", "Current epoch number (default: 1)", (val) => Number(val))
  .option("--json", "Output new committee shares as JSON", false)
  .action((opts) => {
    reshareCommitteePassportCommand({
      shares: opts.shares,
      oldThreshold: opts.oldThreshold,
      newThreshold: opts.newThreshold,
      newTotal: opts.newTotal,
      epoch: opts.epoch,
      json: opts.json,
    });
  });

/* ── serve ── */
program
  .command("serve")
  .description("Start the SkillOS Labs Inc MCP Server runtime locally (defaults to stdio)")
  .option("-p, --port <number>", "Start HTTP/SSE transport on the specified port")
  .option("--stdio", "Force stdio transport; cannot be combined with --port")
  .action((opts) => {
    console.error(chalk.blue("[SkillOS Labs Inc CLI] Starting MCP Server..."));

    if (opts.stdio && opts.port) {
      console.error(chalk.red("[SkillOS Labs Inc CLI] Choose one transport: omit --port for stdio, or use --port <number> for HTTP/SSE."));
      process.exitCode = 1;
      return;
    }

    let port: number | undefined;
    if (opts.port !== undefined) {
      port = Number(opts.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error(chalk.red("[SkillOS Labs Inc CLI] --port must be an integer between 1 and 65535."));
        process.exitCode = 1;
        return;
      }
    }
    const useStdio = opts.stdio === true || port === undefined;

    // Check runtime paths
    const runtimeDist = path.resolve(__dirname, "../../runtime/dist/index.js");
    const runtimeTs = path.resolve(__dirname, "../../runtime/src/index.ts");

    let cmd = "node";
    let args: string[] = [];

    if (!useStdio) {
      const httpDist = path.resolve(__dirname, "../../runtime/dist/http-server.js");
      const httpTs = path.resolve(__dirname, "../../runtime/src/http-server.ts");

      try {
        const fs = require("fs");
        if (fs.existsSync(httpDist)) {
          cmd = "node";
          args = [httpDist];
        } else if (fs.existsSync(httpTs)) {
          cmd = "npx";
          args = ["tsx", httpTs];
        } else {
          console.error(chalk.red("HTTP/SSE mode requires the runtime source checkout; the published skillos-mcp-server package currently provides stdio only."));
          process.exitCode = 1;
          return;
        }
      } catch {
        console.error(chalk.red("HTTP/SSE mode could not find the local runtime server. Run `npm run http` from the runtime directory."));
        process.exitCode = 1;
        return;
      }
    } else {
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
    }

    const child = spawn(cmd, args, {
      stdio: "inherit",
      env: { ...process.env, FORCE_COLOR: "1", ...(port === undefined ? {} : { PORT: String(port) }) },
    });

    child.on("error", (err) => {
      console.error(chalk.red("[SkillOS Labs Inc CLI] Failed to start MCP Server:"), err);
      process.exit(1);
    });

    child.on("exit", (code) => {
      console.error(chalk.yellow(`[SkillOS Labs Inc CLI] MCP Server exited with code ${code}`));
      process.exit(code ?? 1);
    });
  });

/* ── doctor ── */
program
  .command("doctor")
  .alias("test")
  .description("Diagnose and test the SkillOS Labs Inc MCP Server stdio handshake and detected client installations")
  .action(async () => {
    console.log(chalk.bold.cyan("\n[SkillOS Labs Inc Doctor] Diagnostic Check\n"));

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
      console.log(chalk.bold.green("\nAll checks passed! SkillOS Labs Inc MCP Server is healthy and ready for connections.\n"));
    } else {
      console.log(chalk.bold.red("\nHandshake check failed. Check runtime build or logs above.\n"));
      process.exit(1);
    }
  });

/* ── activate ── */
program
  .command("activate <skill-name>")
  .description("Fetch and print the full SDS v1.1 system prompt for a skill via the SkillOS Labs Inc MCP subsystem")
  .option("-l, --local", "Use the local stdio MCP runtime; remote entitlement checks are enabled only when PLATFORM_API_URL is set", false)
  .option("-t, --transport <mode>", "Transport mode: auto | stdio | sse | http", "auto")
  .option("--api-key <key>", "Bearer API key (defaults to SKILLOS_API_KEY env var)")
  .option("--json", "Output result as JSON", false)
  .option("-r, --remote <url>", "Override registry/platform endpoint")
  .action(async (skillName, opts) => {
    await activateCommand(skillName, {
      local: opts.local,
      transport: opts.transport,
      apiKey: opts.apiKey,
      json: opts.json,
      remote: opts.remote,
    });
  });

export { createMcpSession, executeMcpTool, McpSession } from "./mcp-client";

// Global error handler for better error messages
program.exitOverride((err) => {
  if (err.code === "commander.version" || err.code === "commander.helpDisplayed") {
    process.exit(err.exitCode);
  }

  if (err.code === "commander.unknownCommand") {
    const suggested = program.commands
      .map((cmd) => cmd.name())
      .filter((name) => name.includes(err.message.split("'")[1]?.slice(0, 3) || ""));

    console.error(chalk.red(`\n❌ Unknown command: ${err.message.split("'")[1]}\n`));

    if (suggested.length > 0) {
      console.error(chalk.yellow(`Did you mean one of these?`));
      suggested.forEach((cmd) => console.error(chalk.cyan(`  skillos ${cmd}`)));
    }

    console.error(chalk.gray(`\nRun ${chalk.cyan("skillos --help")} to see all available commands\n`));
    process.exit(1);
  }
  throw err;
});

// Handle uncaught errors gracefully
process.on("uncaughtException", (error) => {
  console.error(chalk.red("\n❌ Unexpected error:"), error.message);
  console.error(chalk.gray("\nPlease report this issue at:"));
  console.error(chalk.cyan("  https://github.com/Joshanihub/SkillOS/issues\n"));
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  console.error(chalk.red("\n❌ Unhandled promise rejection:"), reason);
  console.error(chalk.gray("\nPlease report this issue at:"));
  console.error(chalk.cyan("  https://github.com/Joshanihub/SkillOS/issues\n"));
  process.exit(1);
});

program.parse();


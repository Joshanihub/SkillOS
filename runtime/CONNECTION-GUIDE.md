# SkillOS Labs Inc MCP Runtime — Connection Guide

> **Runtime package:** v3.0.3
> **Transports:** stdio for local clients; HTTP/SSE for self-hosted remote clients

For an offline local runtime, leave `PLATFORM_API_URL` unset. Setting it enables remote subscription checks; configure `SKILLOS_API_KEY` as well when checking an account's paid access. Paid skills are denied when remote entitlement verification is unavailable.

---

## What This Is

The local SkillOS Labs Inc MCP Runtime exposes these eight tools:

| Tool                | What it does                                                               |
| ------------------- | -------------------------------------------------------------------------- |
| `list_skills`       | Browse available skills by tier or domain                                  |
| `activate_skill`    | Load a skill as your AI's operating context                                |
| `get_skill_info`    | Inspect a skill's Collaboration Contract and SDS compliance                |
| `chain_skills`      | Run a multi-skill workflow (e.g. Architect → Backend → Database)           |
| `create_workflow`   | Design optimal multi-step skill sequences with rationale                   |
| `get_skill_routing` | Route user requests to the highest-confidence matching skill               |
| `list_connectors`   | List external connectors (GitHub, PostgreSQL, Slack, Stripe, M-Pesa, etc.) |
| `test_connector`    | Validate connector credentials and health                                  |

---

`list_skills` returns a human-readable text list and a machine-readable
`structuredContent` object with `total`, `skills`, and applied `filters`.
Use `structuredContent.skills` when a client needs to count or filter records;
the text content remains available for clients that render MCP text blocks.

## Prerequisites

```bash
# In the runtime/ directory
npm install
npm run build
```

From any shell with npm available, the published CLI can install the local MCP
entry into a supported client configuration, for example:

```bash
npx -y skillos-cli@latest install --client claude
```

Other supported client IDs include `cursor`, `vscode`, `windsurf`, and `zed`.
The installer writes the client-specific config shape and uses the published
runtime package when no local runtime checkout is found.

The packaged registry works without a platform API key. Set a real
`SKILLOS_API_KEY` only when the runtime must hydrate private registry content
from the platform. Premium skill activation requires a real key in the
`api_key` tool argument; do not use placeholder or demo credentials.

---

## Option 1 — Claude Desktop (Recommended for local use)

Add this to your Claude Desktop config file:

**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "skillos": {
      "command": "npx",
      "args": ["-y", "skillos-cli@latest", "serve"]
    }
  }
}
```

Restart Claude Desktop. The eight local runtime tools are then available.

---

## Option 2 — Cursor IDE

Add to Cursor's MCP settings (`Cursor Settings → MCP → Add Server`):

```json
{
  "mcpServers": {
    "skillos": {
      "command": "npx",
      "args": ["-y", "skillos-cli@latest", "serve"]
    }
  }
}
```

---

## Option 3 — VS Code (with MCP extension)

Install the MCP extension from the VS Code marketplace, then add:

```json
{
  "mcpServers": {
    "skillos": {
      "command": "npx",
      "args": ["-y", "skillos-cli@latest", "serve"]
    }
  }
}
```

---

## Option 4 — Any MCP-compatible client (generic stdio)

The server communicates via stdin/stdout JSON-RPC. Start it directly:

```bash
npx -y skillos-mcp-server@latest
```

The server prints startup status to **stderr** (visible in terminal, does not interfere with the JSON-RPC stream on stdout).

---

## Option 5 — Development / Testing (no compile needed)

```bash
cd runtime
npm run dev
```

Uses `tsx` for direct TypeScript execution. Runtime scripts load `platform/.env`
and `platform/.env.local` when present. Create `.env.local` from
`platform/.env.example`; Prisma CLI separately reads `.env`.

For self-hosted HTTP/SSE, use `npm run http` during development or
`npm run http:start` after building. Set a strong `MCP_AUTH_TOKEN` and keep the
service on a private network; it must not be exposed without authentication.

---

## Example Usage (in Claude Desktop)

Once connected, you can say:

```
Use list_skills to show me what's available.
```

```
Activate the ML/AI Specialist — I need to design a RAG system.
```

```
Chain software_architect → backend_specialist → database_specialist
for this task: Build a multi-tenant billing system for the Nigerian market.
```

---

## Verify the Server Is Working

```bash
# Build
cd runtime && npm run build

# Smoke test — the server should print startup info to stderr and wait
node dist/index.js
# Expected output on stderr:
# [SkillOS Labs Inc Runtime v3.0.3] Registry loaded
#   Active skills:   (depends on the packaged registry)
#   Archived skills: 0
# [SkillOS Labs Inc Runtime v3.0.3] Connected via stdio — ready
```

---

## Troubleshooting

| Problem                                          | Fix                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `Cannot find module '@modelcontextprotocol/sdk'` | Run `npm install` in `runtime/`                                                                                           |
| `0 active skills`                                | Reinstall the runtime package or verify the packaged `registry/` files are present. For HTTP mode, check `REGISTRY_PATH`. |
| Server listed in Claude but tools don't appear   | Restart Claude Desktop after editing the config                                                                           |
| Skills show as SDS-invalid                       | The skill file is missing one or more `## Component N` section headers                                                    |

---

_runtime/CONNECTION-GUIDE.md · SkillOS Labs Inc v3.0 · MIT License_

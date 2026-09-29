# SkillOS Labs Inc MCP Runtime — Connection Guide

> **Version:** v3.0
> **Transport:** stdio (for local clients) | HTTP/SSE (for remote — future v3.5)

---

## What This Is

The SkillOS Labs Inc MCP Runtime exposes the entire skill registry as four MCP tools that any compatible AI client can call:

| Tool                | What it does                                                               |
| ------------------- | -------------------------------------------------------------------------- |
| `list_skills`       | Browse all 29+ skills by tier or domain                                    |
| `activate_skill`    | Load a skill as your AI's operating context                                |
| `get_skill_info`    | Inspect a skill's Collaboration Contract and SDS compliance                |
| `chain_skills`      | Run a multi-skill workflow (e.g. Architect → Backend → Database)           |
| `create_workflow`   | Design optimal multi-step skill sequences with rationale                   |
| `get_skill_routing` | Route user requests to the highest-confidence matching skill               |
| `list_connectors`   | List external connectors (GitHub, PostgreSQL, Slack, Stripe, M-Pesa, etc.) |
| `test_connector`    | Validate connector credentials and health                                  |

---

## Prerequisites

```bash
# In the runtime/ directory
npm install
npm run build
```

---

## Option 1 — Claude Desktop (Recommended for local use)

Add this to your Claude Desktop config file:

**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "SkillOS Labs Inc": {
      "command": "node",
      "args": ["C:/Dev/SkillOS Labs Inc/runtime/dist/index.js"],
      "description": "SkillOS Labs Inc skill registry — activate AI specialist skills"
    }
  }
}
```

Restart Claude Desktop. You will see a 🔧 icon in the chat interface. The four SkillOS Labs Inc tools are now available.

---

## Option 2 — Cursor IDE

Add to Cursor's MCP settings (`Cursor Settings → MCP → Add Server`):

```json
{
  "name": "SkillOS Labs Inc",
  "command": "node",
  "args": ["C:/Dev/SkillOS Labs Inc/runtime/dist/index.js"]
}
```

---

## Option 3 — VS Code (with MCP extension)

Install the MCP extension from the VS Code marketplace, then add:

```json
{
  "mcp.servers": {
    "SkillOS Labs Inc": {
      "command": "node",
      "args": ["${workspaceFolder}/runtime/dist/index.js"]
    }
  }
}
```

---

## Option 4 — Any MCP-compatible client (generic stdio)

The server communicates via stdin/stdout JSON-RPC. Start it directly:

```bash
node C:/Dev/SkillOS Labs Inc/runtime/dist/index.js
```

The server prints startup status to **stderr** (visible in terminal, does not interfere with the JSON-RPC stream on stdout).

---

## Option 5 — Development / Testing (no compile needed)

```bash
cd runtime
npm run dev
```

Uses `tsx` for direct TypeScript execution. Useful for testing changes before building.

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
# [SkillOS Labs Inc Runtime v3.0] Started
#   Active skills:   11
#   Archived skills: 0
#   Registry root:   C:\Dev\SkillOS Labs Inc\registry
# [SkillOS Labs Inc Runtime v3.0] Connected via stdio — ready
```

---

## Troubleshooting

| Problem                                          | Fix                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `Cannot find module '@modelcontextprotocol/sdk'` | Run `npm install` in `runtime/`                                                                  |
| `0 active skills`                                | Check that `REGISTRY_ROOT` resolves to the `registry/` directory two levels above `runtime/src/` |
| Server listed in Claude but tools don't appear   | Restart Claude Desktop after editing the config                                                  |
| Skills show as SDS-invalid                       | The skill file is missing one or more `## Component N` section headers                           |

---

_runtime/CONNECTION-GUIDE.md · SkillOS Labs Inc v3.0 · MIT License_

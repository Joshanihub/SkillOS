# skillos-cli

[![npm version](https://img.shields.io/npm/v/skillos-cli.svg)](https://www.npmjs.com/package/skillos-cli)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://github.com/Joshanihub/SkillOS/blob/main/LICENSE)
[![Node Version](https://img.shields.io/node/v/skillos-cli.svg)](https://nodejs.org)

Official Command Line Interface for **SkillOS** — the decentralized operating system and Model Context Protocol (MCP) runtime for autonomous AI agent swarms.

`skillos-cli` connects local AI assistants (Claude Desktop, Cursor, Antigravity, VS Code, Windsurf, Zed, Continue, Cline) to SkillOS MCP tools, inspects and validates Skill Definition Standard (SDS) packages, tests enterprise tool connectors, and verifies cryptographic Agent Passports offline.

---

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Command Reference](#command-reference)
  - [`skillos init`](#skillos-init)
  - [`skillos install` / `connect`](#skillos-install--connect)
  - [`skillos list`](#skillos-list)
  - [`skillos inspect <slug>`](#skillos-inspect-slug)
  - [`skillos validate <path>`](#skillos-validate-path)
  - [`skillos validate-deployment <path>`](#skillos-validate-deployment-path)
  - [`skillos connectors`](#skillos-connectors)
  - [`skillos passport`](#skillos-passport)
  - [`skillos serve`](#skillos-serve)
- [Supported AI Clients](#supported-ai-clients)
- [Community & Governance](#community--governance)
- [License](#license)

---

## Installation

### Global Install (Recommended)

```bash
npm install -g skillos-cli
```

### Instant Execution via `npx`

```bash
npx skillos-cli init
```

---

## Quick Start

1. **Guided Setup Wizard:**
   ```bash
   skillos init
   ```
2. **Auto-Configure Your AI Editor (Cursor, Claude, VS Code, Windsurf):**
   ```bash
   skillos install --all
   ```
3. **Browse Available Skills:**
   ```bash
   skillos list
   ```
4. **Inspect a Skill:**
   ```bash
   skillos inspect fullstack-nextjs-expert
   ```
5. **Verify an Agent Passport Token:**
   ```bash
   skillos passport inspect <jwt-token>
   ```

---

## Command Reference

### `skillos init`

Interactive setup wizard for first-time users. Detects installed AI editors, guides MCP connection, and verifies local tool readiness.

```bash
skillos init
```

---

### `skillos install` / `connect`

Automatically configures Model Context Protocol (MCP) client configuration files (`claude_desktop_config.json`, `.cursor/mcp.json`, etc.) with zero manual JSON editing.

```bash
# Configure all detected AI editors
skillos install --all

# Configure a specific editor
skillos install --claude
skillos install --cursor
skillos install --vscode
skillos install --windsurf

# Also configure common database and cloud tool connectors
skillos install --with-connectors

# Dry-run preview without modifying files
skillos install --all --dry-run
```

---

### `skillos list`

Lists skills from the SkillOS registry. Supports filtering by SDS tier (0–4) or domain keyword.

```bash
# List all skills
skillos list

# Filter by tier (0=Foundational, 1=Domain, 2=Technology, 3=Pattern, 4=Orchestration)
skillos list --tier 2

# Filter by domain keyword
skillos list --vertical security

# Output JSON for automation
skillos list --json
```

---

### `skillos inspect <slug>`

Displays the full SDS manifest, metadata, collaboration contracts, and verification status for any skill by slug.

```bash
skillos inspect security-audit-expert
skillos inspect architecture-review --json
```

---

### `skillos validate <path>`

Validates a local SDS Markdown (`SKILL.md`) or YAML manifest against the canonical Skill Definition Standard specification.

```bash
# Validate local skill
skillos validate ./my-skill/SKILL.md

# Strict mode: fail on warnings
skillos validate ./my-skill/SKILL.md --strict
```

---

### `skillos validate-deployment <path>`

Validates a local Deployment Certification Standard (DCS v1) JSON or YAML document. Checks that all required attestations and security assertions are present before deployment.

```bash
skillos validate-deployment ./deploy-cert.json
```

---

### `skillos connectors`

Inspects, configures, and tests enterprise tool connectors (GitHub, Postgres, Slack, Resend, S3, Memory).

```bash
# List available connectors
skillos connectors list

# Test connection health
skillos connectors test postgres
skillos connectors test github
```

---

### `skillos passport`

Comprehensive offline verification and inspection tools for **Agent Passports** — decentralized, capability-based cryptographic identity tokens for autonomous agent swarms.

#### 1. Inspect Passport Claims & Capabilities
```bash
skillos passport inspect <token>
```
Decodes the JWS token and displays agent identity, authorized capability scopes, resource boundaries, monotonic delegation chains, time windows, and threshold requirements.

#### 2. Offline Cryptographic Verification
```bash
skillos passport verify <token> --public-key <ed25519-public-key-hex>
```
Validates expiration, issuer, audience, and signature offline. Supports air-gapped cryptographic revocation accumulator roots (`--accumulator-root <32-byte-hex>`) and Merkle non-revocation witness proofs.

#### 3. Threshold Quorum & BLS12-381 Aggregate Verification
```bash
# Verify BLS12-381 aggregate signature (constant 48 bytes across K signers)
skillos passport verify <token> \
  --bls-sig <48-byte-sig-hex> \
  --bls-signers <pk1_hex>,<pk2_hex>

# Verify BLS12-381 DKG Master Group signature (O(1) verification, zero public keys in envelope)
skillos passport verify <token> \
  --dkg-sig <48-byte-sig-hex> \
  --dkg-group-pk <96-byte-master-pk-hex> \
  --dkg-indices 1,3
```

#### 4. Cryptographic Key Generation
```bash
# Generate Ed25519 signing keypair
skillos passport keygen ed25519

# Generate BLS12-381 keypair
skillos passport keygen bls

# Generate 2-of-3 Feldman VSS DKG Threshold Key Package
skillos passport keygen dkg --threshold 2 --total 3
```

---

### `skillos serve`

Starts the SkillOS MCP Server runtime locally. Defaults to `stdio` transport for direct AI assistant integration, or `--port` for HTTP/SSE transport.

```bash
# Default stdio transport
skillos serve

# HTTP/SSE transport on custom port
skillos serve --port 8080
```

---

## Supported AI Clients

`skillos-cli` auto-detects and seamlessly integrates with:

- **Claude Desktop** (`claude_desktop_config.json`)
- **Cursor IDE** (`.cursor/mcp.json` and global Cursor config)
- **Google Antigravity** (`.gemini/antigravity-ide/mcp_config.json`)
- **VS Code** (Cline, Roo Code, Continue)
- **Windsurf IDE** (`mcp_config.json`)
- **Zed Editor**
- **Warp Terminal**
- **Goose AI**

---

## Community & Governance

SkillOS is developed openly by the SkillOS Foundation and community contributors.

- **[Code of Conduct](https://github.com/Joshanihub/SkillOS/blob/main/CODE_OF_CONDUCT.md)** — Standards of respect and inclusion.
- **[Contributing Guide](https://github.com/Joshanihub/SkillOS/blob/main/CONTRIBUTING.md)** — How to submit pull requests, bug reports, and new skills.
- **[Security Policy](https://github.com/Joshanihub/SkillOS/blob/main/SECURITY.md)** — Vulnerability reporting and responsible disclosure.
- **[Issue Tracker](https://github.com/Joshanihub/SkillOS/issues)** — Bug reports and feature requests.
- **[Main Repository](https://github.com/Joshanihub/SkillOS)** — SkillOS monorepo (platform, registry, runtime, sdk, cli).

---

## License

`skillos-cli` is open-source software licensed under the **[Apache License 2.0](https://github.com/Joshanihub/SkillOS/blob/main/LICENSE)**.

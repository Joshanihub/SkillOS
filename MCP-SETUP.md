# SkillOS Labs MCP Setup Guide

**⚠️ Problem**: Getting HTTP 403 Forbidden when trying to use SkillOS through MCP clients like Cursor, Claude Desktop, VS Code, or Windsurf?

**Root Cause**: The SkillOS MCP server requires authentication via API key, but most default configurations don't include the authorization header.

---

## Quick Fix (All Clients)

### Step 1: Get Your API Key

1. Log in to [founderskillos.xyz](https://founderskillos.xyz)
2. Navigate to **Settings → API Keys**
3. Copy your API key (format: `sk-os_...`)

### Step 2: Set Environment Variable

Choose your operating system:

#### **Windows (PowerShell)**
```powershell
# Temporary (current session only)
$env:SKILLOS_API_KEY = "sk-os_YOUR_KEY_HERE"

# Permanent (user profile)
[System.Environment]::SetEnvironmentVariable("SKILLOS_API_KEY", "sk-os_YOUR_KEY_HERE", "User")
```

#### **macOS/Linux (bash/zsh)**
```bash
# Add to ~/.bashrc, ~/.zshrc, or ~/.profile
export SKILLOS_API_KEY="sk-os_YOUR_KEY_HERE"

# Then reload
source ~/.bashrc  # or ~/.zshrc
```

### Step 3: Configure Your MCP Client

Choose your AI coding tool:

---

## Cursor Configuration

**File Location**: `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global)

```json
{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:SKILLOS_API_KEY}"
      }
    }
  }
}
```

**Important**: Cursor uses `${env:VAR_NAME}` syntax for environment variables.

**Restart Cursor** after updating the configuration.

---

## Claude Code (CLI)

**Command**:
```bash
claude mcp add --transport http skillos \
  --scope project \
  https://founderskillos.xyz/api/mcp \
  --header 'Authorization: Bearer ${SKILLOS_API_KEY}'
```

This creates `.mcp.json` in your project root:

```json
{
  "mcpServers": {
    "skillos": {
      "type": "http",
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer ${SKILLOS_API_KEY}"
      }
    }
  }
}
```

**Important**: 
- Claude Code requires `"type": "http"` for remote servers
- Uses `${VAR}` syntax (no `env:` prefix)
- Single quotes in the `--header` flag prevent shell expansion

---

## Claude Desktop

**File Location**:
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

Claude Desktop **does not support remote MCP servers with custom headers** in the config file.

**Workaround**: Use custom connectors through the UI:
1. Open Claude Desktop
2. Go to **Settings → Customize → Connectors**
3. Add custom connector with URL: `https://founderskillos.xyz/api/mcp`
4. Set authentication mode appropriately

---

## VS Code

**File Location**: `.vscode/mcp.json` (workspace) or user profile `mcp.json`

Open with: **Command Palette → MCP: Open User Configuration**

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "skillos-api-key",
      "description": "SkillOS API Key",
      "password": true
    }
  ],
  "servers": {
    "skillos": {
      "type": "http",
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer ${input:skillos-api-key}"
      }
    }
  }
}
```

**Alternative** (environment variable):
```json
{
  "servers": {
    "skillos": {
      "type": "http",
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:SKILLOS_API_KEY}"
      }
    }
  }
}
```

**Note**: VS Code will prompt for the API key on first use with the `inputs` approach, and stores it securely.

---

## Windsurf / Devin Desktop

**File Location**: `mcp_config.json` (for legacy Cascade agent)

```json
{
  "mcpServers": {
    "skillos": {
      "serverUrl": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:SKILLOS_API_KEY}"
      }
    }
  }
}
```

**Important**: Windsurf uses `serverUrl` instead of `url`.

---

## Troubleshooting

### ❌ Still Getting 403 Forbidden?

**Check 1: Environment Variable is Set**
```bash
# Windows (PowerShell)
$env:SKILLOS_API_KEY

# macOS/Linux
echo $SKILLOS_API_KEY
```
Should output your API key. If empty, re-run Step 2 above.

**Check 2: Restart Your Client**

Most MCP clients cache environment variables at startup. After setting `SKILLOS_API_KEY`, fully quit and restart your AI coding tool.

**Check 3: Syntax is Correct**

Each client has different variable syntax:
- **Cursor**: `${env:SKILLOS_API_KEY}`
- **Claude Code**: `${SKILLOS_API_KEY}`
- **VS Code**: `${env:SKILLOS_API_KEY}` or `${input:id}`
- **Windsurf**: `${env:SKILLOS_API_KEY}`

**Check 4: API Key is Valid**

Test with curl:
```bash
curl -X POST https://founderskillos.xyz/api/mcp \
  -H "Authorization: Bearer YOUR_API_KEY_HERE" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Should return a JSON response with `"jsonrpc":"2.0"` and a list of tools. If you get 401/403, regenerate your API key.

---

### ❌ Error: "Parse error: Invalid JSON"

The MCP server received malformed JSON. This usually happens when:
- Shell escaping is wrong in curl commands
- Config file has trailing commas or syntax errors

**Fix**: Validate your JSON configuration with a linter or use the exact examples above.

---

### ❌ Variables Not Expanding (Shows Literal `${env:...}`)

**Cause**: Environment variable wasn't set before the client started, or the client doesn't support that syntax.

**Fix**:
1. Set the environment variable in your shell profile (`.bashrc`, `.zshrc`, etc.)
2. Fully quit and restart your terminal
3. Launch your AI client from that terminal
4. Verify syntax matches your client (see table below)

---

### ❌ Connection Timeout / Cannot Reach Server

**Check**:
- Internet connection is working
- `https://founderskillos.xyz/api/mcp` is reachable (not blocked by firewall/proxy)
- No corporate VPN blocking the endpoint

---

## Client Syntax Reference

| Client | Config File | Top Key | URL Field | Auth Header Syntax | Variable Syntax |
|--------|-------------|---------|-----------|-------------------|-----------------|
| **Cursor** | `.cursor/mcp.json` | `mcpServers` | `url` | `headers.Authorization` | `${env:VAR}` |
| **Claude Code** | `.mcp.json` | `mcpServers` | `url` + `type: "http"` | `headers.Authorization` | `${VAR}` |
| **VS Code** | `.vscode/mcp.json` | `servers` | `url` + `type: "http"` | `headers.Authorization` | `${env:VAR}` or `${input:id}` |
| **Windsurf** | `mcp_config.json` | `mcpServers` | `serverUrl` | `headers.Authorization` | `${env:VAR}` |

---

## Security Best Practices

1. **Never commit API keys to git**
   - Add `*.json` with credentials to `.gitignore`
   - Commit config shape with variable references only

2. **Use environment variables**
   - Store keys in shell profile or system environment
   - Reference them with `${env:VAR}` syntax in configs

3. **Rotate keys when team members leave**
   - Generate new keys in SkillOS dashboard
   - Update environment variable on your machine

4. **Use least-privilege keys**
   - Create separate keys per project if available
   - Revoke unused keys

5. **Watch for trailing whitespace**
   - Common cause of 401/403 errors
   - Paste keys carefully, trim whitespace

---

## Testing Your Configuration

Once configured, test by asking your AI client:

```
List all available SkillOS skills
```

Or:

```
Activate the software_architect skill and describe its capabilities
```

You should see a list of 53+ skills or a detailed skill description. If you get a 403 error, revisit the troubleshooting section above.

---

## Additional Resources

- [SkillOS Documentation](https://founderskillos.xyz/docs)
- [MCP Protocol Specification](https://modelcontextprotocol.io/)
- [Report Issues](https://github.com/Joshanihub/SkillOS/issues)

---

**Still stuck?** Open an issue with:
1. Your MCP client name and version
2. Operating system
3. The exact error message
4. Output of `echo $SKILLOS_API_KEY` (redact the actual key value)

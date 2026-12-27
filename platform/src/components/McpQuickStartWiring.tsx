"use client";

import { useState } from "react";
import { Check, Copy, PlugsConnected } from "@phosphor-icons/react";
import styles from "@/app/page.module.css";

type ClientTarget = "cursor" | "zed" | "claude";

const CLIENT_CONFIGS: Record<ClientTarget, { label: string; tokenHint: string; snippet: string }> = {
  cursor: {
    label: "Cursor / VS Code",
    tokenHint: "${env:SKILLOS_API_KEY}",
    snippet: `{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${env:SKILLOS_API_KEY}"
      }
    }
  }
}`,
  },
  zed: {
    label: "Zed",
    tokenHint: "${SKILLOS_API_KEY}",
    snippet: `{
  "context_servers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${SKILLOS_API_KEY}"
      }
    }
  }
}`,
  },
  claude: {
    label: "Claude Desktop",
    tokenHint: "Connector UI / Bearer sk-os_...",
    snippet: `{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer sk-os_YOUR_API_KEY"
      }
    }
  }
}`,
  },
};

export function McpQuickStartWiring() {
  const [target, setTarget] = useState<ClientTarget>("cursor");
  const [copied, setCopied] = useState(false);

  const active = CLIENT_CONFIGS[target];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(active.snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.mcpWiringShell}>
      {/* Blueprint Wiring Trace Header */}
      <div className={styles.mcpWiringDiagram} aria-hidden="true">
        <div className={styles.mcpWireNode}>
          <span className={styles.mcpWireTag}>NODE_A // CLIENT</span>
          <strong>{active.label}</strong>
        </div>
        <svg className={styles.mcpWireSvg} viewBox="0 0 120 24" fill="none">
          <line x1="0" y1="12" x2="112" y2="12" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
          <polygon points="112,8 120,12 112,16" fill="var(--accent)" />
        </svg>
        <div className={styles.mcpWireNode}>
          <span className={styles.mcpWireTag}>TOKEN_SLOT</span>
          <code>{active.tokenHint}</code>
        </div>
        <svg className={styles.mcpWireSvg} viewBox="0 0 120 24" fill="none">
          <line x1="0" y1="12" x2="112" y2="12" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
          <polygon points="112,8 120,12 112,16" fill="var(--accent)" />
        </svg>
        <div className={styles.mcpWireNode}>
          <span className={styles.mcpWireTag}>NODE_B // GATEWAY</span>
          <code>/api/mcp</code>
        </div>
      </div>

      {/* Client Target Selector + Copy Action */}
      <div className={styles.mcpWiringBar}>
        <div className={styles.mcpClientTabs} role="tablist" aria-label="MCP client configuration targets">
          {(Object.keys(CLIENT_CONFIGS) as ClientTarget[]).map((key) => {
            const isActive = target === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTarget(key)}
                className={isActive ? `${styles.mcpClientTab} ${styles.mcpClientTabActive}` : styles.mcpClientTab}
              >
                <PlugsConnected size={14} weight="duotone" aria-hidden="true" />
                {CLIENT_CONFIGS[key].label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={styles.mcpCopyBtn}
          aria-label={`Copy ${active.label} MCP configuration JSON`}
        >
          {copied ? <Check size={14} weight="bold" aria-hidden="true" /> : <Copy size={14} weight="duotone" aria-hidden="true" />}
          <span>{copied ? "Copied" : "Copy JSON"}</span>
        </button>
      </div>

      <div className={styles.mcpCodeBody}>
        <pre className={styles.mcpCodePre}>
          <code>{active.snippet}</code>
        </pre>
      </div>

      <div className={styles.mcpCodeFooter} role="status" aria-live="polite">
        <span>
          Active slot: <code>{active.tokenHint}</code> · Endpoint: <code>https://founderskillos.xyz/api/mcp</code>
        </span>
      </div>
    </div>
  );
}

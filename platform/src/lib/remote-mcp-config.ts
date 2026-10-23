/**
 * Produces a remote MCP connection config without embedding bearer credentials.
 * Clients complete OAuth or configure a user-scoped API key after import.
 */
export function buildRemoteMcpConfig(baseUrl: string): { mcpServers: Record<string, unknown> } {
  return {
    mcpServers: {
      skillos: {
        url: `${baseUrl}/api/mcp`,
        description: "SkillOS Labs Inc cloud MCP gateway — sign in with OAuth or configure a user-scoped API key in your MCP client.",
      },
    },
  };
}

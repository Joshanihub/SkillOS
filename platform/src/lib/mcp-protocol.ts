/** Protocol version advertised by the SkillOS Streamable HTTP MCP route. */
export const MCP_PROTOCOL_VERSION = "2025-03-26" as const;

/** Current stateless MCP protocol revision served by the official v2 SDK. */
export const MCP_MODERN_PROTOCOL_VERSION = "2026-07-28" as const;

/** Protocol versions supported by the public MCP gateway. */
export const MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  MCP_MODERN_PROTOCOL_VERSION,
  MCP_PROTOCOL_VERSION,
] as const;

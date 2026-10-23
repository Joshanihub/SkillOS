export type ConnectorConnectionStatus = "connected" | "not_connected" | "unknown";

export interface PublicConnectorCatalogEntry {
  slug: string;
  name: string;
  description: string;
  category: string;
  authType: string;
  status: string;
  region: string;
  oauthScopes: string;
  connectionStatus: ConnectorConnectionStatus;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Normalize GET /api/connectors and discard IDs, timestamps, and unrelated fields. */
export function parsePublicConnectorCatalogResponse(payload: unknown): PublicConnectorCatalogEntry[] {
  if (!isRecord(payload) || payload.status !== "ok" || !Array.isArray(payload.connectors)) {
    throw new Error("The connector catalog response has an unsupported shape.");
  }

  if (typeof payload.count !== "number" || payload.count !== payload.connectors.length) {
    throw new Error("The connector catalog count does not match its entries.");
  }

  return payload.connectors.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new Error(`The connector catalog entry at index ${index} is invalid.`);
    }

    const slug = nonEmptyString(entry.slug);
    const name = nonEmptyString(entry.name);
    const status = nonEmptyString(entry.status);
    const connectionStatus = entry.connectionStatus;

    if (!slug || !name || !status) {
      throw new Error(`The connector catalog entry at index ${index} is missing required fields.`);
    }
    if (
      connectionStatus !== "connected"
      && connectionStatus !== "not_connected"
      && connectionStatus !== "unknown"
    ) {
      throw new Error(`The connector catalog entry at index ${index} has an invalid connection state.`);
    }

    return {
      slug,
      name,
      description: nonEmptyString(entry.description) ?? "",
      category: nonEmptyString(entry.category) ?? "General",
      authType: nonEmptyString(entry.authType) ?? "Not listed",
      status,
      region: nonEmptyString(entry.region) ?? "Not specified",
      oauthScopes: nonEmptyString(entry.oauthScopes) ?? "",
      connectionStatus,
    };
  });
}

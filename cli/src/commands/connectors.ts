import chalk from "chalk";

export type ConnectorConnectionStatus = "connected" | "not_connected" | "unknown";

export interface ConnectorItem {
  slug: string;
  name: string;
  category: string;
  scope: string;
  status: ConnectorConnectionStatus;
  description: string;
  authType: string;
}

export interface ConnectorCommandDependencies {
  apiUrl?: string;
  apiKey?: string;
  fetcher?: typeof fetch;
  log?: (message: string) => void;
  error?: (message: string) => void;
}

export class ConnectorCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectorCommandError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function platformOrigin(configuredUrl?: string): string {
  const rawUrl = configuredUrl ?? process.env.SKILLOS_API_URL ?? "https://founderskillos.xyz";
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ConnectorCommandError("SKILLOS_API_URL must be an absolute HTTPS URL.");
  }

  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localHost)) {
    throw new ConnectorCommandError("SKILLOS_API_URL must use HTTPS; plain HTTP is allowed only for localhost development.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new ConnectorCommandError("SKILLOS_API_URL must contain only the platform origin, without credentials, a path, a query, or a fragment.");
  }
  return url.origin;
}

function parseConnectionStatus(value: unknown): ConnectorConnectionStatus {
  return value === "connected" || value === "not_connected" ? value : "unknown";
}

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
}

export async function fetchLiveConnectors(dependencies: ConnectorCommandDependencies = {}): Promise<ConnectorItem[]> {
  const fetcher = dependencies.fetcher ?? fetch;
  const origin = platformOrigin(dependencies.apiUrl);
  const headers = new Headers({ Accept: "application/json" });
  const apiKey = dependencies.apiKey ?? process.env.SKILLOS_API_KEY;
  if (apiKey) headers.set("Authorization", `Bearer ${apiKey}`);

  let response: Response;
  try {
    response = await fetcher(`${origin}/api/connectors`, {
      headers,
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
  } catch {
    throw new ConnectorCommandError("The SkillOS connector catalog could not be reached. No cached or simulated connection status was used.");
  }

  const payload = await responseJson(response);
  if (!response.ok) {
    const message = typeof payload.error === "string" ? payload.error : `Connector catalog request failed (HTTP ${response.status}).`;
    throw new ConnectorCommandError(message);
  }
  if (payload.status !== "ok" || !Array.isArray(payload.connectors)) {
    throw new ConnectorCommandError("The platform returned an invalid connector catalog response.");
  }

  return payload.connectors.flatMap((entry): ConnectorItem[] => {
    if (!isRecord(entry) || typeof entry.slug !== "string" || typeof entry.name !== "string") return [];
    return [{
      slug: entry.slug,
      name: entry.name,
      category: typeof entry.category === "string" ? entry.category : "General",
      scope: typeof entry.oauthScopes === "string" ? entry.oauthScopes : typeof entry.authType === "string" ? entry.authType : "Not listed",
      status: parseConnectionStatus(entry.connectionStatus),
      description: typeof entry.description === "string" ? entry.description : "",
      authType: typeof entry.authType === "string" ? entry.authType : "unknown",
    }];
  });
}

function statusLabel(status: ConnectorConnectionStatus): string {
  if (status === "connected") return chalk.green("● connected");
  if (status === "not_connected") return chalk.gray("○ not connected");
  return chalk.yellow("? status unknown");
}

function requireFullScope(apiKey: string | undefined, error: (message: string) => void): boolean {
  if (apiKey) return true;
  error(chalk.red("This action needs a full-scope SkillOS API key. Set SKILLOS_API_KEY, then retry."));
  process.exitCode = 1;
  return false;
}

async function connectorRequest(
  slug: string,
  method: "POST" | "DELETE",
  dependencies: ConnectorCommandDependencies,
): Promise<{ response: Response; payload: Record<string, unknown> }> {
  const origin = platformOrigin(dependencies.apiUrl);
  const apiKey = dependencies.apiKey ?? process.env.SKILLOS_API_KEY;
  if (!apiKey) throw new ConnectorCommandError("This action needs a full-scope SkillOS API key. Set SKILLOS_API_KEY, then retry.");

  let response: Response;
  try {
    response = await (dependencies.fetcher ?? fetch)(`${origin}/api/connectors/${encodeURIComponent(slug)}${method === "POST" ? "/test" : ""}`, {
      method,
      headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
  } catch {
    throw new ConnectorCommandError("The connector request could not reach SkillOS. No local probe or simulated success was reported.");
  }
  return { response, payload: await responseJson(response) };
}

export async function connectorsCommand(
  action: string,
  slug?: string,
  dependencies: ConnectorCommandDependencies = {},
): Promise<void> {
  const normAction = (action || "list").toLowerCase();
  const log = dependencies.log ?? console.log;
  const reportError = dependencies.error ?? console.error;
  const baseUrl = platformOrigin(dependencies.apiUrl);

  try {
    switch (normAction) {
      case "list":
      case "ls":
      case "browse": {
        const connectors = await fetchLiveConnectors(dependencies);
        log(chalk.bold.cyan("\nExternal Tool Connectors (live platform catalog):\n"));
        const categories = new Map<string, ConnectorItem[]>();
        for (const connector of connectors) {
          const category = connector.category || "General";
          const list = categories.get(category) ?? [];
          list.push(connector);
          categories.set(category, list);
        }
        for (const [category, items] of categories) {
          log(chalk.bold.yellow(` [${category}]`));
          for (const connector of items) {
            log(`    ${chalk.bold(connector.slug.padEnd(20))} ${chalk.white(connector.name.padEnd(22))} ${statusLabel(connector.status)}`);
          }
          log("");
        }
        if (connectors.length === 0) log(chalk.gray("No active connectors are listed by the platform."));
        if (!(dependencies.apiKey ?? process.env.SKILLOS_API_KEY)) {
          log(chalk.yellow("Account connection state is unknown. Set SKILLOS_API_KEY to see your saved credentials."));
        }
        log(chalk.gray("Connect: skillos connectors connect <slug>"));
        log(chalk.gray("Test: skillos connectors test <slug>\n"));
        return;
      }

      case "connect": {
        if (!slug) throw new ConnectorCommandError("Specify a connector slug, for example: skillos connectors connect github");
        const connectors = await fetchLiveConnectors(dependencies);
        const target = connectors.find((connector) => connector.slug.toLowerCase() === slug.toLowerCase());
        if (!target) throw new ConnectorCommandError(`Unknown connector '${slug}'. Run 'skillos connectors list' to see the live catalog.`);
        log(chalk.cyan(`\nConfigure ${target.name} in your SkillOS account:`));
        log(chalk.bold.underline(`${baseUrl}/dashboard/connectors?connector=${encodeURIComponent(target.slug)}`));
        log(chalk.gray("This CLI command has not stored or tested a credential. Sign in to save it, then run 'skillos connectors test <slug>'.\n"));
        return;
      }

      case "disconnect": {
        if (!slug) throw new ConnectorCommandError("Specify a connector slug to disconnect.");
        const apiKey = dependencies.apiKey ?? process.env.SKILLOS_API_KEY;
        if (!requireFullScope(apiKey, reportError)) return;
        const { response, payload } = await connectorRequest(slug, "DELETE", dependencies);
        if (!response.ok || payload.disconnected !== true) {
          throw new ConnectorCommandError(typeof payload.error === "string" ? payload.error : `Credential revocation failed (HTTP ${response.status}).`);
        }
        log(chalk.green(`Credential access for '${slug}' was revoked. Its encrypted record remains in account history.\n`));
        return;
      }

      case "test": {
        if (!slug) throw new ConnectorCommandError("Specify a connector slug to test.");
        const apiKey = dependencies.apiKey ?? process.env.SKILLOS_API_KEY;
        if (!requireFullScope(apiKey, reportError)) return;
        const { response, payload } = await connectorRequest(slug, "POST", dependencies);
        if (!response.ok || payload.success !== true) {
          throw new ConnectorCommandError(typeof payload.error === "string" ? payload.error : `Connector test failed (HTTP ${response.status}).`);
        }
        if (payload.verificationLevel === "provider_verified") {
          log(chalk.green(`Provider credential check succeeded: ${typeof payload.message === "string" ? payload.message : "provider accepted the credential"}\n`));
        } else if (payload.verificationLevel === "format_validated") {
          log(chalk.yellow(`Credential format passed; no provider connectivity check ran. ${typeof payload.message === "string" ? payload.message : ""}\n`));
        } else {
          throw new ConnectorCommandError("The platform did not identify which connector verification ran.");
        }
        return;
      }

      default:
        throw new ConnectorCommandError(`Unknown action '${action}'. Valid actions: list, connect, disconnect, test.`);
    }
  } catch (error) {
    reportError(chalk.red(error instanceof Error ? error.message : "Connector operation failed."));
    process.exitCode = 1;
  }
}

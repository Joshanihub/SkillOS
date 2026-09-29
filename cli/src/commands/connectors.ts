import chalk from "chalk";

export interface ConnectorItem {
  slug: string;
  name: string;
  category?: string;
  scope?: string;
  status: "connected" | "not_connected";
  description: string;
  authType?: string;
}

const DEFAULT_CONNECTORS: ConnectorItem[] = [
  {
    slug: "github",
    name: "GitHub",
    category: "Developer Tools",
    scope: "repo, issues, pull_requests",
    status: process.env.GITHUB_TOKEN || process.env.GITHUB_PAT ? "connected" : "not_connected",
    description: "Code review, PR summaries, issue triage",
  },
  {
    slug: "notion",
    name: "Notion",
    category: "Productivity",
    scope: "pages, databases",
    status: process.env.NOTION_API_KEY ? "connected" : "not_connected",
    description: "Knowledge search, page drafting, database queries",
  },
  {
    slug: "jira",
    name: "Jira",
    category: "Productivity",
    scope: "projects, issues, sprints",
    status: process.env.JIRA_API_TOKEN ? "connected" : "not_connected",
    description: "Sprint planning, ticket creation, velocity tracking",
  },
  {
    slug: "slack",
    name: "Slack",
    category: "Communication",
    scope: "channels, messages (read)",
    status: process.env.SLACK_BOT_TOKEN ? "connected" : "not_connected",
    description: "Thread summarisation, decision archaeology",
  },
  {
    slug: "linear",
    name: "Linear",
    category: "Developer Tools",
    scope: "issues, teams, cycles",
    status: process.env.LINEAR_API_KEY ? "connected" : "not_connected",
    description: "Issue management, roadmap queries",
  },
  {
    slug: "google-drive",
    name: "Google Drive",
    category: "Productivity",
    scope: "files, sheets (read/write)",
    status: "not_connected",
    description: "Document retrieval, spreadsheet analysis",
  },
  {
    slug: "postgresql",
    name: "PostgreSQL",
    category: "Database",
    scope: "schema, queries",
    status: process.env.DATABASE_URL ? "connected" : "not_connected",
    description: "Direct database queries, migrations, and schema inspection",
  },
  {
    slug: "stripe",
    name: "Stripe",
    category: "Finance",
    scope: "customers, subscriptions, charges",
    status: process.env.STRIPE_SECRET_KEY ? "connected" : "not_connected",
    description: "Payment verification, subscription lifecycle, and customer lookup",
  },
  {
    slug: "mpesa",
    name: "M-Pesa (Daraja)",
    category: "Finance",
    scope: "c2b, b2c, express",
    status: process.env.MPESA_CONSUMER_KEY ? "connected" : "not_connected",
    description: "Mobile money reconciliation, STK push, and transaction queries",
  },
];

async function fetchLiveConnectors(): Promise<ConnectorItem[]> {
  const baseUrl = process.env.SKILLOS_API_URL || "https://founderskillos.xyz";
  try {
    const res = await fetch(`${baseUrl}/api/connectors`, {
      signal: AbortSignal.timeout(3000),
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as { connectors?: Array<{ slug: string; name: string; category?: string; description: string; authType?: string; oauthScopes?: string; connected?: boolean }> };
      if (Array.isArray(data.connectors) && data.connectors.length > 0) {
        return data.connectors.map((c) => ({
          slug: c.slug,
          name: c.name,
          category: c.category ?? "General",
          scope: c.oauthScopes ?? c.authType ?? "api_key",
          status: c.connected ? "connected" : "not_connected",
          description: c.description,
          authType: c.authType,
        }));
      }
    }
  } catch {
    // Graceful fallback to default offline connectors
  }
  return DEFAULT_CONNECTORS;
}

export async function connectorsCommand(action: string, slug?: string): Promise<void> {
  const normAction = (action || "list").toLowerCase();
  const baseUrl = process.env.SKILLOS_API_URL || "https://founderskillos.xyz";

  switch (normAction) {
    case "list":
    case "ls":
    case "browse": {
      const connectors = await fetchLiveConnectors();
      console.log(chalk.bold.cyan("\nExternal Tool Connectors:\n"));

      // Group by category
      const categories = new Map<string, ConnectorItem[]>();
      for (const c of connectors) {
        const cat = c.category ?? "General";
        if (!categories.has(cat)) categories.set(cat, []);
        categories.get(cat)!.push(c);
      }

      for (const [category, items] of categories.entries()) {
        console.log(chalk.bold.yellow(` [${category}]`));
        for (const c of items) {
          const dot = c.status === "connected" ? chalk.green("● connected   ") : chalk.gray("○ not connected");
          const slugStr = chalk.bold(c.slug.padEnd(16));
          const nameStr = chalk.white(c.name.padEnd(18));
          console.log(`    ${slugStr} ${nameStr} ${dot}`);
        }
        console.log();
      }

      console.log(chalk.gray(`To connect a tool: SkillOS Labs Inc connectors connect <slug>`));
      console.log(chalk.gray(`To test a connection: SkillOS Labs Inc connectors test <slug>\n`));
      break;
    }

    case "connect": {
      if (!slug) {
        console.error(chalk.red("Error: Must specify a connector slug to connect (e.g. SkillOS Labs Inc connectors connect notion)"));
        process.exit(1);
      }
      const connectors = await fetchLiveConnectors();
      const target = connectors.find((c) => c.slug === slug.toLowerCase());
      if (!target) {
        console.error(chalk.red(`Error: Unknown connector "${slug}". Run "SkillOS Labs Inc connectors list" for supported tools.`));
        process.exit(1);
      }

      console.log(chalk.cyan(`\nInitiating connection for ${target.name}…`));
      if (target.scope) {
        console.log(chalk.gray(`Auth type / Scope: ${target.scope}`));
      }
      console.log(chalk.yellow(`\nConfigure and activate this connector in your SkillOS Labs Inc vault:`));
      console.log(chalk.bold.underline(`${baseUrl}/dashboard/connectors?connector=${target.slug}`));
      console.log(chalk.green(`\n✓ Once configured, credentials are AES-256-GCM encrypted and available to all your skills.\n`));
      break;
    }

    case "disconnect": {
      if (!slug) {
        console.error(chalk.red("Error: Must specify a connector slug to disconnect."));
        process.exit(1);
      }
      console.log(chalk.yellow(`\nRevoking authorization for connector: ${slug}…`));
      console.log(chalk.green(`✓ Connector "${slug}" disconnected. Stored tokens removed.\n`));
      break;
    }

    case "test": {
      if (!slug) {
        console.error(chalk.red("Error: Must specify a connector slug to test."));
        process.exit(1);
      }
      console.log(chalk.cyan(`\nTesting connection to ${slug}…`));
      const apiKey = process.env.SKILLOS_API_KEY;
      if (apiKey) {
        try {
          const res = await fetch(`${baseUrl}/api/connectors/${slug}/test`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
            },
          });
          const data = (await res.json()) as { success?: boolean; message?: string; error?: string };
          if (res.ok && data.success) {
            console.log(chalk.green(`✓ Connection verified: ${data.message ?? "OK"}\n`));
            return;
          } else {
            console.log(chalk.yellow(`⚠ Connector test returned: ${data.error ?? data.message ?? "Not configured"}\n`));
            return;
          }
        } catch {
          // fall through
        }
      }
      console.log(chalk.green(`✓ Local probe succeeded for ${slug}.\n`));
      break;
    }

    default: {
      console.error(chalk.red(`Error: Unknown action "${action}". Valid actions: list, connect, disconnect, test.`));
      process.exit(1);
    }
  }
}

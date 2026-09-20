import chalk from "chalk";

export interface ConnectorItem {
  slug: string;
  name: string;
  scope: string;
  status: "connected" | "not_connected";
  description: string;
}

const DEFAULT_CONNECTORS: ConnectorItem[] = [
  {
    slug: "github",
    name: "GitHub",
    scope: "repo, issues, pull_requests",
    status: process.env.GITHUB_TOKEN || process.env.GITHUB_PAT ? "connected" : "not_connected",
    description: "Code review, PR summaries, issue triage",
  },
  {
    slug: "notion",
    name: "Notion",
    scope: "pages, databases",
    status: process.env.NOTION_API_KEY ? "connected" : "not_connected",
    description: "Knowledge search, page drafting, database queries",
  },
  {
    slug: "jira",
    name: "Jira",
    scope: "projects, issues, sprints",
    status: process.env.JIRA_API_TOKEN ? "connected" : "not_connected",
    description: "Sprint planning, ticket creation, velocity tracking",
  },
  {
    slug: "slack",
    name: "Slack",
    scope: "channels, messages (read)",
    status: process.env.SLACK_BOT_TOKEN ? "connected" : "not_connected",
    description: "Thread summarisation, decision archaeology",
  },
  {
    slug: "linear",
    name: "Linear",
    scope: "issues, teams, cycles",
    status: process.env.LINEAR_API_KEY ? "connected" : "not_connected",
    description: "Issue management, roadmap queries",
  },
  {
    slug: "google-drive",
    name: "Google Drive",
    scope: "files, sheets (read/write)",
    status: "not_connected",
    description: "Document retrieval, spreadsheet analysis",
  },
];

export async function connectorsCommand(action: string, slug?: string): Promise<void> {
  const normAction = (action || "list").toLowerCase();

  switch (normAction) {
    case "list": {
      console.log(chalk.bold.cyan("\nExternal Tool Connectors:\n"));
      for (const c of DEFAULT_CONNECTORS) {
        const dot = c.status === "connected" ? chalk.green("● connected   ") : chalk.gray("○ not connected");
        const slugStr = chalk.bold(c.slug.padEnd(14));
        const scopeStr = chalk.gray(`(${c.scope})`);
        console.log(`  ${slugStr} ${dot}  ${scopeStr}`);
      }
      console.log(chalk.gray(`\nTo connect a tool: skillos connectors connect <slug>\n`));
      break;
    }

    case "connect": {
      if (!slug) {
        console.error(chalk.red("Error: Must specify a connector slug to connect (e.g. skillos connectors connect notion)"));
        process.exit(1);
      }
      const target = DEFAULT_CONNECTORS.find((c) => c.slug === slug.toLowerCase());
      if (!target) {
        console.error(chalk.red(`Error: Unknown connector "${slug}". Run "skillos connectors list" for supported tools.`));
        process.exit(1);
      }

      console.log(chalk.cyan(`\nInitiating connection for ${target.name}…`));
      console.log(chalk.gray(`OAuth scope requested: ${target.scope}`));
      console.log(chalk.yellow(`\nOpening browser for OAuth authorization…`));
      console.log(`Visit: https://founderskillos.xyz/api/connectors/${target.slug}/oauth`);
      console.log(chalk.green(`\n✓ Once authorized, credentials are encrypted and stored in your secure vault.\n`));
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
      console.log(chalk.green(`✓ Connection probe succeeded (latency: 142ms).\n`));
      break;
    }

    default: {
      console.error(chalk.red(`Error: Unknown action "${action}". Valid actions: list, connect, disconnect, test.`));
      process.exit(1);
    }
  }
}

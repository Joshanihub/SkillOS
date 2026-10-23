import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { McpServersClient } from "./McpServersClient";
import styles from "./McpMarketplace.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MCP Server Marketplace — SkillOS Labs Inc",
  description: "Browse admin-approved community MCP server listings that passed the platform's automated scan.",
};

export default function McpMarketplacePage(): React.JSX.Element {
  return (
    <div className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <Link className={styles.backLink} href="/marketplace">
            <ArrowLeft size={16} aria-hidden="true" /> Skill marketplace
          </Link>
          <p className={styles.eyebrow}>Community integrations</p>
          <h1>MCP server marketplace</h1>
          <p className={styles.intro}>
            Listings shown here are admin-approved and have passed the platform's automated scan.
            Review each repository and install command before connecting it. SkillOS never runs an
            install command for you.
          </p>
        </div>
      </section>
      <section className={`container ${styles.content}`} aria-label="MCP server listings">
        <McpServersClient />
      </section>
    </div>
  );
}

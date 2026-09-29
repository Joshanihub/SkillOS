/**
 * Metadata for /docs/getting-started
 *
 * Kept in a separate layout so the page.tsx can be "use client"
 * while still exporting proper OpenGraph + title tags.
 */
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Getting Started — SkillOS Labs Inc",
  description:
    "Interactive five-chapter tutorial: install the CLI, browse the skill registry, activate skills in Antigravity, Claude, Cursor, Windsurf, Zed, and 14+ AI tools, connect external tools, and publish your own skill.",
  openGraph: {
    title: "Getting Started with SkillOS Labs Inc",
    description:
      "Thirty-minute interactive guide. Go from zero to running domain-expert AI skills in your favourite AI client.",
    type: "article",
  },
};

export default function DocsGettingStartedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

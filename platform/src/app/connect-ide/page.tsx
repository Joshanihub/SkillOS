import type { Metadata } from "next";
import { ConnectIdeClient } from "./ConnectIdeClient";

export const metadata: Metadata = {
  title: "Connect IDE via MCP — SkillOS Labs Inc",
  description:
    "Integrate SkillOS deterministic skills and autonomous agents into Claude Desktop, Cursor, Antigravity, Windsurf, Zed, and VS Code using Model Context Protocol (MCP).",
};

export default function ConnectIdePage() {
  return <ConnectIdeClient />;
}

import type { Metadata } from "next";
import { ConnectIdeClient } from "./ConnectIdeClient";

export const metadata: Metadata = {
  title: "Connect IDE via MCP — SkillOS Labs Inc",
  description:
    "Connect MCP clients to the SkillOS registry and current API tools; runtime availability depends on the selected endpoint, authorization, and configured providers.",
};

export default function ConnectIdePage() {
  return <ConnectIdeClient />;
}

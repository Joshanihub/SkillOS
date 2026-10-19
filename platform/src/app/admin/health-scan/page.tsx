import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import HealthScanClient from "./HealthScanClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Full Body Scan — Admin | SkillOS Labs Inc",
  description: "Real-time 7-layer platform health diagnostic across database, registry, auth, integrations, MCP runtime, ingestion, and edge compatibility.",
};

export default async function HealthScanPage() {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");
  return <HealthScanClient />;
}

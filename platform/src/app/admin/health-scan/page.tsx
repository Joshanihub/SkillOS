import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import HealthScanClient from "./HealthScanClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Health Checks — Admin | SkillOS Labs Inc",
  description: "Selected live, configuration, registry-shape, and stored-data checks for SkillOS platform operations.",
};

export default async function HealthScanPage() {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");
  return <HealthScanClient />;
}

/**
 * admin/waitlist/page.tsx — Server component wrapper
 *
 * Metadata only works in server components. The interactive waitlist UI
 * lives in WaitlistClient.tsx ("use client"). This file is the server
 * entry point that NextJS needs to export metadata correctly.
 */

import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { WaitlistClient } from "./WaitlistClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Waitlist — SkillOS Labs Inc Admin" };

export default async function AdminWaitlistPage() {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");
  return <WaitlistClient />;
}
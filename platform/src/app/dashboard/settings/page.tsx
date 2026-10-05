import type { Metadata } from "next";
import { SettingsClient } from "./SettingsClient";

export const metadata: Metadata = {
  title: "Settings — Dashboard — SkillOS Labs Inc",
  description: "Configure runtime model routing, deterministic governance, and operational notifications.",
};

export default function DashboardSettingsPage() {
  return <SettingsClient />;
}

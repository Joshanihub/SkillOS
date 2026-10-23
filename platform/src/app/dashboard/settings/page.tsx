import type { Metadata } from "next";
import { SettingsClient } from "./SettingsClient";

export const metadata: Metadata = {
  title: "Settings — Dashboard — SkillOS Labs Inc",
  description: "Set account-scoped model provider and response style preferences.",
};

export default function DashboardSettingsPage() {
  return <SettingsClient />;
}

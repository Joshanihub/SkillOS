import type { Metadata } from "next";
import { WorkflowBuilder } from "./WorkflowBuilder";

export const metadata: Metadata = { title: "Workflow Studio — SkillOS", description: "Compose reliable agentic workflows from triggers, skills, and verified outcomes." };

export default function WorkflowsPage() {
  return <main className="page-body workflow-page"><div className="container section"><WorkflowBuilder /></div></main>;
}

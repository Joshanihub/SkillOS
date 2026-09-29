import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AnswerStudio } from "./AnswerStudio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Answer Studio — SkillOS Labs Inc",
  description:
    "Research-backed answers with grounded evidence, uncertainty quantification, and AI-human alignment tracking.",
};

export default async function AnswersPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/answers");

  return (
    <div className="page-body">
      <AnswerStudio />
    </div>
  );
}

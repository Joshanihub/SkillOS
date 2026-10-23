import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AnswerStudio } from "./AnswerStudio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Answer Studio — SkillOS Labs Inc",
  description:
    "Search provider excerpts with source links, retrieval limitations, and human decision records.",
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

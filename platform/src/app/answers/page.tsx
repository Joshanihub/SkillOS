import type { Metadata } from "next";
import { AnswerStudio } from "./AnswerStudio";

export const metadata: Metadata = { title: "Answer Studio", description: "Research-backed What, Why, When, and How answers with evidence and uncertainty." };

export default function AnswersPage() { return <main className="page-body"><AnswerStudio /></main>; }

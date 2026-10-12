import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import StudioClient from "./StudioClient";

export const metadata = {
  title: "Skill Studio | SkillOS Labs Inc",
  description: "Capture, structure, and encode professional domain expertise into validated SDS skills.",
};

export default async function StudioPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login?from=/studio");
  }

  return <StudioClient />;
}

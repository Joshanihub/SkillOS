import type { Metadata } from "next";
import { StartClient } from "./StartClient";

export const metadata: Metadata = {
  title: "Get Started — SkillOS Labs Inc",
  description:
    "Choose a task and copy a structured starter prompt, or open a SkillOS tool. A prompt template does not activate a registry skill or verify an AI response.",
};

export default function StartPage(): React.JSX.Element {
  return <StartClient />;
}

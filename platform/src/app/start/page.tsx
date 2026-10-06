import type { Metadata } from "next";
import { StartClient } from "./StartClient";

export const metadata: Metadata = {
  title: "Get Started — SkillOS Labs Inc",
  description:
    "The simple, non-technical guide to using SkillOS with ChatGPT, Claude, or any AI assistant. Pick a goal and get instant expert output in seconds.",
};

export default function StartPage(): React.JSX.Element {
  return <StartClient />;
}

import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import "@/styles/globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Providers } from "@/components/Providers";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "SkillOS", template: "%s — SkillOS" },
  description:
    "The Open AI Skills Operating System. Encode domain expertise as structured, tier-graded AI skills. Model-agnostic. MCP-native. MIT licensed.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000"),
  openGraph: { type: "website", siteName: "SkillOS" },
  icons: { 
    icon: "/icon.jpg",
    shortcut: "/icon.jpg",
    apple: "/icon.jpg",
  },
  manifest: "/manifest.json",
  keywords: ["AI skills", "MCP", "AI agents", "skill registry", "LLM", "open source"],
};

const FOOTER_LINKS = {
  Platform:  [["Browse Skills", "/skills"], ["Answer Studio", "/answers"], ["Connectors", "/connectors"], ["Skill Studio", "/studio"]],
  Verticals: [["Healthcare", "/verticals/healthcare"], ["Fintech", "/verticals/fintech"], ["Legal", "/verticals/legal"], ["Cybersecurity", "/verticals/cybersecurity"]],
  Project:   [["GitHub", "https://github.com/Joshanihub/SkillOS"], ["Contributing", "/contribute"], ["Pricing", "/pricing"]],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* Anti-FOUC: read theme from localStorage before first paint. */}
        <Script
          id="theme-script"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('skillos-theme');if(t!=='dark'){document.documentElement.setAttribute('data-theme','light');}}catch(e){document.documentElement.setAttribute('data-theme','light');}`,
          }}
        />
        <Providers session={session}>
          {/* Skip-to-content for keyboard accessibility */}
          <a href="#main-content" className="skip-link">
            Skip to content
          </a>

          <Nav />

          <main id="main-content" tabIndex={-1}>
            {children}
          </main>

          <Footer />
        </Providers>
      </body>
    </html>
  );
}

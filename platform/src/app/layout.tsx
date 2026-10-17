import type { Metadata } from "next";
import "@/styles/globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { DualAssistantInterface } from "@/components/DualAssistantInterface";
import { CookieConsent } from "@/components/CookieConsent";
import { Providers } from "@/components/Providers";
import { ServiceStatusBanner } from "@/components/ServiceStatusBanner";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "SkillOS Labs Inc", template: "%s — SkillOS Labs Inc" },
  description:
    "The Open AI Skills Operating System. Encode domain expertise as structured, tier-graded AI skills. Model-agnostic. MCP-native. Apache 2.0 (standard) · BSL 1.1 (platform).",
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000"),
  openGraph: { type: "website", siteName: "SkillOS Labs Inc" },
  icons: {
    icon: "/icon.jpg",
    shortcut: "/icon.jpg",
    apple: "/icon.jpg",
  },
  manifest: "/manifest.json",
  keywords: ["AI skills", "MCP", "AI agents", "skill registry", "LLM", "open source"],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* The global stylesheet defaults to the light theme. ThemeProvider restores a saved preference after hydration. */}
        <Providers session={session}>
          {/* Skip-to-content for keyboard accessibility */}
          <a href="#main-content" className="skip-link">
            Skip to content
          </a>

          <Nav />
          <ServiceStatusBanner />

          <main id="main-content" className="flex-1 flex flex-col" tabIndex={-1}>
            {children}
          </main>

          <Footer />
          <DualAssistantInterface />
          <CookieConsent />
        </Providers>
      </body>
    </html>
  );
}

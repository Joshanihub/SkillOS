import type { Metadata } from "next";
import Link from "next/link";
import "@/styles/globals.css";
import { Nav } from "@/components/Nav";
import { Providers } from "@/components/Providers";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "SkillOS", template: "%s — SkillOS" },
  description: "The Open AI Skills Operating System. Encode domain expertise as structured, tier-graded AI skills.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000"),
  openGraph: { type: "website", siteName: "SkillOS" },
  icons: { icon: "/favicon.ico" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Anti-flash: set data-theme before first paint to avoid FOUC */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var s=localStorage.getItem('theme'),m=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',s||m);}catch(e){}`,
          }}
        />
      </head>
      <body>
        <Providers session={session}>
          <Nav />
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <footer style={{
            borderTop: "1px solid var(--surface-2)",
            background: "var(--surface-1)",
            padding: "var(--space-12) 0",
            marginTop: "auto",
          }}>
            <div className="container" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-8)" }}>
              <div style={{ maxWidth: 280 }}>
                <Link href="/" style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: "var(--text-xl)", color: "var(--text-primary)", letterSpacing: "-0.04em", display: "block", marginBottom: "var(--space-3)" }}>
                  Skill<span style={{ color: "var(--accent)" }}>OS</span>
                </Link>
                <p style={{ fontSize: "var(--text-sm)", margin: 0, lineHeight: 1.6 }}>
                  The open AI Skills Operating System. Encode any expert as a structured, tier-graded AI skill.
                </p>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-3)", margin: 0 }}>
                  MIT License · Owned by the world
                </p>
              </div>

              <div style={{ display: "flex", gap: "var(--space-12)", flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>Platform</div>
                  {[["Skills", "/skills"], ["Pricing", "/pricing"], ["Connectors", "/connectors"], ["Studio", "/studio"]].map(([l, h]) => (
                    <div key={h} style={{ marginBottom: "var(--space-2)" }}>
                      <Link href={h} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>{l}</Link>
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>Verticals</div>
                  {[["Healthcare", "/verticals/healthcare"], ["Fintech", "/verticals/fintech"], ["Legal", "/verticals/legal"], ["Cybersecurity", "/verticals/cybersecurity"]].map(([l, h]) => (
                    <div key={h} style={{ marginBottom: "var(--space-2)" }}>
                      <Link href={h} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>{l}</Link>
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>Project</div>
                  {[["GitHub", "https://github.com/joshuamwangangi/skillos"], ["Changelog", "/changelog"], ["Docs", "/docs"], ["Contributing", "/contributing"]].map(([l, h]) => (
                    <div key={h} style={{ marginBottom: "var(--space-2)" }}>
                      <Link href={h} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>{l}</Link>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="container" style={{ paddingTop: "var(--space-8)", marginTop: "var(--space-8)", borderTop: "1px solid var(--surface-2)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-4)", alignItems: "center" }}>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
                © {new Date().getFullYear()} SkillOS contributors. Open-source, MIT licensed.
              </p>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
                🌍 Global-first · African connectors: M-Pesa · Paystack · Flutterwave
              </p>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import "@/styles/globals.css";
import { Nav } from "@/components/Nav";
import { Providers } from "@/components/Providers";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "SkillOS", template: "%s — SkillOS" },
  description:
    "The Open AI Skills Operating System. Encode domain expertise as structured, tier-graded AI skills. Model-agnostic. MCP-native. MIT licensed.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000"),
  openGraph: { type: "website", siteName: "SkillOS" },
  icons: { icon: "/favicon.ico" },
  keywords: ["AI skills", "MCP", "AI agents", "skill registry", "LLM", "open source"],
};

const FOOTER_LINKS = {
  Platform:  [["Browse Skills", "/skills"], ["Pricing", "/pricing"], ["Connectors", "/connectors"], ["Skill Studio", "/studio"]],
  Verticals: [["Healthcare", "/verticals/healthcare"], ["Fintech", "/verticals/fintech"], ["Legal", "/verticals/legal"], ["Cybersecurity", "/verticals/cybersecurity"]],
  Project:   [["GitHub", "https://github.com/Joshanihub/SkillOS"], ["Changelog", "/changelog"], ["Docs", "/docs"], ["Contributing", "/contribute"]],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/*
          Anti-FOUC: read theme from localStorage before first paint.
          Default is dark (no data-theme attr). Light mode sets data-theme="light".
        */}
        <script
          id="theme-script"
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('skillos-theme'),p=window.matchMedia('(prefers-color-scheme:light)').matches;if(t==='light'||(!t&&p)){document.documentElement.setAttribute('data-theme','light');}}catch(e){}`,
          }}
        />
      </head>
      <body>
        <Providers session={session}>
          {/* Skip-to-content for keyboard accessibility */}
          <a
            href="#main-content"
            style={{
              position: "absolute",
              top: -100,
              left: 8,
              background: "var(--accent)",
              color: "#fff",
              padding: "8px 16px",
              borderRadius: "var(--radius-md)",
              fontWeight: 600,
              fontSize: "var(--text-sm)",
              zIndex: 9999,
              transition: "top 0.1s",
            }}
            onFocus={e => { (e.target as HTMLAnchorElement).style.top = "8px"; }}
            onBlur={e => { (e.target as HTMLAnchorElement).style.top = "-100px"; }}
          >
            Skip to content
          </a>

          <Nav />

          <main id="main-content" tabIndex={-1}>
            {children}
          </main>

          {/* ── Footer ───────────────────────────────────────────────────── */}
          <footer
            role="contentinfo"
            style={{
              borderTop: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              paddingBlock: "var(--space-16)",
            }}
          >
            <div
              className="container"
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: "var(--space-12)",
                alignItems: "flex-start",
              }}
            >
              {/* Brand column */}
              <div style={{ maxWidth: 300 }}>
                <Link
                  href="/"
                  style={{
                    fontFamily: "var(--font-body)",
                    fontWeight: 800,
                    fontSize: "var(--text-xl)",
                    letterSpacing: "-0.04em",
                    color: "var(--text-primary)",
                    display: "block",
                    marginBottom: "var(--space-4)",
                  }}
                >
                  Skill<span style={{ color: "var(--accent)" }}>OS</span>
                </Link>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-4)" }}>
                  The open standard for structured AI agent behavior.
                  Not a prompt library. A governance layer.
                </p>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                  MIT License · Global-first · MCP-native<br />
                  M-Pesa · Paystack · Flutterwave supported
                </p>
              </div>

              {/* Nav columns */}
              <div style={{ display: "flex", gap: "var(--space-12)", flexWrap: "wrap" }}>
                {Object.entries(FOOTER_LINKS).map(([section, links]) => (
                  <div key={section}>
                    <div
                      className="overline"
                      style={{ marginBottom: "var(--space-4)", display: "block" }}
                    >
                      {section}
                    </div>
                    <ul>
                      {links.map(([label, href]) => (
                        <li key={href} style={{ marginBottom: "var(--space-2)" }}>
                          <Link
                            href={href}
                            style={{
                              fontSize: "var(--text-sm)",
                              color: "var(--text-secondary)",
                              transition: "color 150ms",
                            }}
                            onMouseEnter={e => { (e.target as HTMLElement).style.color = "var(--text-primary)"; }}
                            onMouseLeave={e => { (e.target as HTMLElement).style.color = "var(--text-secondary)"; }}
                          >
                            {label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom bar */}
            <div
              className="container"
              style={{
                marginTop: "var(--space-10)",
                paddingTop: "var(--space-6)",
                borderTop: "1px solid var(--border-subtle)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "var(--space-4)",
              }}
            >
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
                © {new Date().getFullYear()} SkillOS contributors. Open-source, MIT licensed.
              </p>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>
                Built with Next.js · Prisma · GSAP · Three.js
              </p>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}

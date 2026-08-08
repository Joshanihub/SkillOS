"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ThemeToggle } from "./ThemeProvider";
import { useSession, signIn, signOut } from "next-auth/react";

const NAV_LINKS = [
  { href: "/skills",     label: "Skills"      },
  { href: "/connectors", label: "Connectors"  },
  { href: "/contribute", label: "Contribute"  },
  { href: "/studio",     label: "Studio"      },
  { href: "/pricing",    label: "Pricing"     },
];

export function Nav() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <header className="nav" role="banner">
        <div className="container nav__inner">
          {/* Logo */}
          <Link href="/" className="nav__logo" aria-label="SkillOS — home">
            Skill<span className="nav__logo--accent">OS</span>
          </Link>

          {/* Desktop nav links */}
          <nav className="nav__links" aria-label="Main navigation">
            {NAV_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={`nav__link ${pathname.startsWith(href) ? "nav__link--active" : ""}`}
                aria-current={pathname.startsWith(href) ? "page" : undefined}
                id={`nav-link-${label.toLowerCase()}`}
              >
                {label}
              </Link>
            ))}
            {session?.user?.role === "admin" && (
              <Link
                href="/admin"
                className={`nav__link ${pathname.startsWith("/admin") ? "nav__link--active" : ""}`}
                id="nav-link-admin"
              >
                Admin
              </Link>
            )}
          </nav>

          {/* Actions */}
          <div className="nav__actions">
            {/* Theme toggle */}
            <ThemeToggle />

            {status === "loading" ? (
              <div className="skeleton" style={{ width: 80, height: 34, borderRadius: "var(--radius-md)" }} />
            ) : session ? (
              <>
                <Link href="/dashboard" className="btn btn--secondary btn--sm" id="nav-dashboard-btn">
                  Dashboard
                </Link>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => signOut({ callbackUrl: "/" })}
                  id="nav-signout-btn"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => signIn("github")}
                  id="nav-signin-btn"
                >
                  Sign in
                </button>
                <Link href="/pricing" className="btn btn--primary btn--sm" id="nav-upgrade-btn">
                  Get started
                </Link>
              </>
            )}

            {/* Mobile hamburger */}
            <button
              className="btn btn--ghost btn--sm"
              style={{ display: "none" }}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-menu"
              onClick={() => setMobileOpen((o) => !o)}
              id="nav-mobile-toggle"
              data-mobile-toggle
            >
              {mobileOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile menu */}
      {mobileOpen && (
        <nav
          id="mobile-menu"
          aria-label="Mobile navigation"
          style={{
            position: "fixed",
            top: 64,
            inset: "64px 0 0",
            zIndex: "var(--z-overlay)",
            background: "var(--glass-bg-strong)",
            backdropFilter: "var(--glass-blur)",
            padding: "var(--space-6)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-3)",
          }}
        >
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="btn btn--secondary"
              onClick={() => setMobileOpen(false)}
              style={{ justifyContent: "flex-start" }}
            >
              {label}
            </Link>
          ))}
          {session ? (
            <>
              <Link href="/dashboard" className="btn btn--primary" onClick={() => setMobileOpen(false)}>Dashboard</Link>
              <button className="btn btn--ghost" onClick={() => { signOut({ callbackUrl: "/" }); setMobileOpen(false); }}>Sign out</button>
            </>
          ) : (
            <Link href="/login" className="btn btn--primary" onClick={() => setMobileOpen(false)}>Get started free</Link>
          )}
        </nav>
      )}

      {/* CSS to show hamburger on mobile */}
      <style>{`
        @media (max-width: 768px) {
          [data-mobile-toggle] { display: flex !important; }
        }
      `}</style>
    </>
  );
}

"use client";

/**
 * Nav.tsx — Premium Navigation
 *
 * Features:
 * - Glass blur background that intensifies on scroll (GSAP)
 * - Phosphor icons for visual weight in action buttons
 * - Instrument Serif wordmark
 * - Animated active indicator
 * - Responsive mobile drawer
 */

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { ThemeToggle } from "./ThemeProvider";
import { useSession, signIn, signOut } from "next-auth/react";
import { ConnectMcpModal } from "./ConnectMcpModal";
import { ChangelogNavBadge } from "./ChangelogNavBadge";

// ─── Phosphor-style icon stubs (lightweight inline SVGs) ───────────────────────
// We use @phosphor-icons/react but keep these as inline fallbacks.
import {
  Brain,
  Lightning,
  Gear,
  Stack,
  Tag,
  ArrowSquareOut,
  SignOut,
  UserCircle,
  List,
  X,
  Storefront,
  Terminal,
  BookOpen,
  Lifebuoy,
} from "@phosphor-icons/react";

const NAV_LINKS = [
  { href: "/start", label: "Quick Start", icon: <Lightning size={15} weight="duotone" /> },
  { href: "/marketplace", label: "Marketplace", section: "marketplace", icon: <Storefront size={15} weight="duotone" /> },
  { href: "/answers", label: "Answers", icon: <Brain size={15} weight="duotone" /> },
  { href: "/skills", label: "Registry", section: "skills", icon: <Stack size={15} weight="duotone" /> },
  { href: "/connectors", label: "Connectors", section: "connectors", icon: <Lightning size={15} weight="duotone" /> },
  { href: "/studio", label: "Studio", section: "studio", icon: <Brain size={15} weight="duotone" /> },
  { href: "/docs", label: "Docs", icon: <BookOpen size={15} weight="duotone" /> },
  { href: "/pricing", label: "Pricing", icon: <Tag size={15} weight="duotone" /> },
];

// Links only shown in mobile drawer (space-constrained on desktop)
const MOBILE_ONLY_LINKS = [
  { href: "/support", label: "Support", icon: <Lifebuoy size={15} weight="duotone" /> },
];

export function Nav() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  const isDashboardRoute = pathname.startsWith("/dashboard");

  // GSAP scroll-driven nav backdrop
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nav = navRef.current;
    if (!nav) return;

    const onScroll = () => {
      const scrolled = window.scrollY > 20;
      nav.style.setProperty(
        "--nav-bg",
        scrolled
          ? "var(--glass-bg-strong)"
          : "var(--glass-bg)"
      );
      nav.style.borderBottomColor = scrolled
        ? "var(--border-default)"
        : "var(--glass-border)";
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock body scroll when mobile menu open
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen]);

  // Close mobile nav on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isAdmin = session?.user?.role === "admin";

  return (
    <>
      {/* ── Desktop Nav ─────────────────────────────────────────── */}
      <header
        ref={navRef}
        className="nav"
        role="banner"
        style={{ background: "var(--nav-bg, var(--glass-bg))" }}
      >
        <div className="container nav__inner">
          {/* Wordmark */}
          <Link href="/" className="nav__logo" aria-label="SkillOS Labs Inc — home" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Image src="/icon.jpg" alt="SkillOS Labs Inc Icon" width={32} height={32} style={{ borderRadius: '6px' }} />
            <span>Skill<span className="nav__logo--accent">OS</span></span>
          </Link>

          {/* Desktop links */}
          <nav className="nav__links" aria-label="Main navigation">
            {NAV_LINKS.map(({ href, label, icon, section }) => {
              const active = pathname === href || pathname.startsWith(href + "/");
              return (
                <Link
                  key={href}
                  href={href}
                  id={`nav-link-${label.toLowerCase().replace(/\s/g, "-")}`}
                  aria-current={active ? "page" : undefined}
            style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                    color: active ? "var(--text-primary)" : "var(--text-secondary)",
                    padding: "5px 9px",
                    borderRadius: "var(--radius-sm)",
                    background: active ? "var(--surface-2)" : "transparent",
                    transition: "color 150ms, background 150ms",
                    whiteSpace: "nowrap",
                  }}
                  onMouseEnter={e => {
                    if (!active) {
                      (e.currentTarget as HTMLElement).style.color = "var(--text-primary)";
                      (e.currentTarget as HTMLElement).style.background = "var(--surface-1)";
                    }
                  }}
                  onMouseLeave={e => {
                    if (!active) {
                      (e.currentTarget as HTMLElement).style.color = "var(--text-secondary)";
                      (e.currentTarget as HTMLElement).style.background = "transparent";
                    }
                  }}
                >
                  {icon}
                  {label}
                  {section && <ChangelogNavBadge section={section} />}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                href="/admin"
                id="nav-link-admin"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  fontSize: "var(--text-sm)", fontWeight: 500,
                  color: pathname.startsWith("/admin") ? "var(--text-primary)" : "var(--text-secondary)",
                  padding: "6px 12px", borderRadius: "var(--radius-sm)",
                  background: pathname.startsWith("/admin") ? "var(--surface-2)" : "transparent",
                }}
              >
                <Gear size={15} weight="duotone" />
                Admin
              </Link>
            )}
          </nav>

          {/* Actions */}
          <div className="nav__actions">
            <button
              className="btn btn--secondary btn--sm"
              onClick={() => setMcpModalOpen(true)}
              id="nav-connect-ide-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              title="Connect SkillOS Labs Inc to Antigravity, Claude, Cursor, or any AI tool via MCP"
            >
              <Terminal size={14} weight="bold" />
              Connect IDE
            </button>
            <ThemeToggle />

            {status === "loading" ? (
              <div className="skeleton" style={{ width: 80, height: 34, borderRadius: "var(--radius-md)" }} />
            ) : session ? (
              <>
                <Link
                  href="/dashboard/profile"
                  className="btn btn--ghost btn--sm"
                  id="nav-profile-btn"
                  title="Your Developer Profile"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 8px" }}
                >
                  {session.user?.image ? (
                    <Image
                      src={session.user.image}
                      alt={session.user.name || "User"}
                      width={18}
                      height={18}
                      style={{ borderRadius: "50%" }}
                    />
                  ) : (
                    <UserCircle size={16} weight="duotone" />
                  )}
                  <span style={{ maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {session.user?.name?.split(" ")[0] || "Profile"}
                  </span>
                </Link>
                <Link href="/dashboard" className="btn btn--secondary btn--sm" id="nav-dashboard-btn">
                  <UserCircle size={15} weight="duotone" />
                  Dashboard
                </Link>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => signOut({ callbackUrl: "/" })}
                  id="nav-signout-btn"
                >
                  <SignOut size={14} />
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
                  Get started free
                  <ArrowSquareOut size={13} />
                </Link>
              </>
            )}

            {/* Mobile hamburger — styled with theme background for high visibility.
                Hidden on /dashboard where DashboardShell provides the workspace drawer toggle */}
            {!isDashboardRoute && (
              <button
                className="nav__mobile-toggle"
                aria-label={mobileOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileOpen}
                aria-controls="mobile-menu"
                onClick={() => setMobileOpen(o => !o)}
                id="nav-mobile-toggle"
                data-mobile-toggle
                style={{
                  display: "none",
                  background: "var(--surface-2)",
                  border: "1px solid var(--border-default)",
                  borderRadius: "var(--radius-md)",
                  padding: "6px 10px",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "var(--shadow-sm)",
                  transition: "background 150ms ease, border-color 150ms ease",
                }}
              >
                {mobileOpen ? <X size={20} weight="bold" /> : <List size={20} weight="bold" />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Mobile Drawer ────────────────────────────────────────── */}
      {mobileOpen && !isDashboardRoute && (
        <nav
          id="mobile-menu"
          aria-label="Mobile navigation"
          data-lenis-prevent="true"
          style={{
            position: "fixed",
            top: 64,
            inset: "64px 0 0",
            zIndex: "var(--z-overlay, 500)",
            background: "var(--bg-surface)",
            padding: "var(--space-6)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-2)",
            overflowY: "auto",
            overscrollBehavior: "contain",
          }}
        >
          {NAV_LINKS.map(({ href, label, icon, section }) => (
            <Link
              key={href}
              href={href}
              className="btn btn--secondary"
              onClick={() => setMobileOpen(false)}
              style={{ justifyContent: "flex-start", gap: 8, height: 48 }}
            >
              {icon}
              {label}
              {section && <ChangelogNavBadge section={section} />}
            </Link>
          ))}
          {MOBILE_ONLY_LINKS.map(({ href, label, icon }) => (
            <Link
              key={href}
              href={href}
              className="btn btn--secondary"
              onClick={() => setMobileOpen(false)}
              style={{ justifyContent: "flex-start", gap: 8, height: 48 }}
            >
              {icon}
              {label}
            </Link>
          ))}
          <Link
            href="/connect-ide"
            className="btn btn--secondary"
            onClick={() => setMobileOpen(false)}
            style={{ justifyContent: "flex-start", gap: 8, height: 48 }}
          >
            <Terminal size={16} weight="duotone" /> Connect IDE
          </Link>
          <hr style={{ borderColor: "var(--border-subtle)", margin: "var(--space-2) 0" }} />
          {session ? (
            <>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="btn btn--secondary"
                  onClick={() => setMobileOpen(false)}
                  style={{ justifyContent: "flex-start", height: 48 }}
                >
                  <Gear size={16} weight="duotone" /> Admin
                </Link>
              )}
              <Link
                href="/dashboard"
                className="btn btn--secondary"
                onClick={() => setMobileOpen(false)}
                style={{ justifyContent: "flex-start", height: 48 }}
              >
                <UserCircle size={16} weight="duotone" /> Dashboard
              </Link>
              <Link
                href="/dashboard/profile"
                className="btn btn--secondary"
                onClick={() => setMobileOpen(false)}
                style={{ justifyContent: "flex-start", height: 48 }}
              >
                <UserCircle size={16} weight="duotone" /> Profile & Settings
              </Link>
              <button
                className="btn btn--ghost"
                onClick={() => { signOut({ callbackUrl: "/" }); setMobileOpen(false); }}
                style={{ justifyContent: "flex-start", height: 48 }}
              >
                <SignOut size={16} /> Sign out
              </button>
            </>
          ) : (
            <Link
              href="/pricing"
              className="btn btn--primary"
              onClick={() => setMobileOpen(false)}
              style={{ height: 48 }}
            >
              Get started free →
            </Link>
          )}
        </nav>
      )}

      {/* Responsive: show hamburger on mobile, collapse mid-range, hide desktop actions on mobile */}
      <style>{`
        @media (max-width: 1024px) {
          [data-mobile-toggle] { display: inline-flex !important; }
          .nav__links { display: none !important; }
          #nav-connect-ide-btn span,
          #nav-dashboard-btn span { display: none; }
        }
        [data-mobile-toggle]:hover {
          background: var(--surface-3) !important;
          border-color: var(--border-default) !important;
        }
        @media (max-width: 768px) {
          #nav-connect-ide-btn { display: none !important; }
          #nav-upgrade-btn { display: none !important; }
          #nav-signout-btn { display: none !important; }
          #nav-dashboard-btn { display: none !important; }
          #nav-profile-btn span { display: none !important; }
          .nav__actions { gap: var(--space-2) !important; }
        }
        @media (max-width: 640px) {
          #nav-signin-btn { display: none !important; }
        }
        @media (min-width: 1025px) and (max-width: 1200px) {
          #nav-connect-ide-btn { padding-inline: 8px !important; }
        }
      `}</style>

      <ConnectMcpModal isOpen={mcpModalOpen} onClose={() => setMcpModalOpen(false)} />
    </>
  );
}

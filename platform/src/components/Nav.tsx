"use client";

/**
 * Nav.tsx — Modern Professional Navigation
 *
 * Design Architecture:
 * - Left-aligned navigation links with comfortable breathing room (no center collision)
 * - Clean text links on desktop without visual clutter
 * - Accessible "More ▾" dropdown for secondary links (Studio, Docs, Pricing, Admin)
 * - Modern, crisp Lucide stroke icons replacing generic duotone icons
 * - Responsive mobile drawer with high touch-target affordance
 * - Interactive Changelog badge with live release popover preview
 */

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { ThemeToggle } from "./ThemeProvider";
import { useSession, signIn, signOut } from "next-auth/react";
import { ConnectMcpModal } from "./ConnectMcpModal";
import { NavigationNewBadge } from "./NavigationNewBadge";
import {
  Terminal,
  User,
  List,
  ArrowSquareOut,
  Question,
  Lifebuoy,
} from "@phosphor-icons/react";
import {
  CaretDown,
  SignOut,
  X,
  BookOpen,
  Tag,
  Cpu,
  Plug,
  Shield,
  Compass,
  ShoppingBag,
  Stack,
  ClockCounterClockwise,
} from "@phosphor-icons/react";

// Top-level primary desktop links (space-optimized)
const PRIMARY_NAV_LINKS = [
  { href: "/start", label: "Quick Start", icon: <Compass size={16} /> },
  { href: "/marketplace", label: "Marketplace", section: "marketplace", icon: <ShoppingBag size={16} /> },
  { href: "/skills", label: "Registry", section: "skills", icon: <Stack size={16} /> },
  { href: "/answers", label: "Answers", icon: <Question size={16} /> },
  { href: "/connectors", label: "Connectors", section: "connectors", icon: <Plug size={16} /> },
];

// Secondary links grouped neatly in "More ▾" dropdown on desktop
const SECONDARY_NAV_LINKS = [
  { href: "/studio", label: "Studio", section: "studio", icon: <Cpu size={15} /> },
  { href: "/docs", label: "Docs", icon: <BookOpen size={15} /> },
  { href: "/changelog", label: "Changelog", section: "changelog", icon: <ClockCounterClockwise size={15} /> },
  { href: "/pricing", label: "Pricing", icon: <Tag size={15} /> },
];

// All links displayed inside mobile drawer
const ALL_MOBILE_LINKS = [
  ...PRIMARY_NAV_LINKS,
  ...SECONDARY_NAV_LINKS,
  { href: "/support", label: "Support", icon: <Lifebuoy size={16} /> },
];

export function Nav() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [moreDropdownOpen, setMoreDropdownOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const moreDropdownRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);

  const isDashboardRoute = pathname.startsWith("/dashboard");
  const isAdmin = (session?.user?.role === "admin" || session?.user?.role === "platform_owner");

  const isSecondaryActive = SECONDARY_NAV_LINKS.some(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  ) || (isAdmin && pathname.startsWith("/admin"));

  // Scroll-driven nav backdrop blur
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nav = navRef.current;
    if (!nav) return;

    const onScroll = () => {
      const scrolled = window.scrollY > 20;
      nav.style.setProperty(
        "--nav-bg",
        scrolled ? "var(--glass-bg-strong)" : "var(--glass-bg)"
      );
      nav.style.borderBottomColor = scrolled
        ? "var(--border-default)"
        : "var(--glass-border)";
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock body scroll and trap focus when mobile menu open
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    if (mobileOpen) {
      // Focus first focusable link inside drawer
      const timer = setTimeout(() => {
        const firstFocusable = mobileMenuRef.current?.querySelector<HTMLElement>(
          'a, button, [tabindex]:not([tabindex="-1"])'
        );
        firstFocusable?.focus();
      }, 50);
      return () => {
        clearTimeout(timer);
        document.body.style.overflow = "";
      };
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  // Mobile menu keyboard handler (Escape & Focus Trap)
  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpen(false);
        mobileToggleRef.current?.focus();
        return;
      }

      if (event.key === "Tab" && mobileMenuRef.current) {
        const focusable = mobileMenuRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const firstElement = focusable[0];
        const lastElement = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === firstElement) {
          event.preventDefault();
          lastElement.focus();
        } else if (!event.shiftKey && document.activeElement === lastElement) {
          event.preventDefault();
          firstElement.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  // Close menus on route change
  useEffect(() => {
    setMobileOpen(false);
    setMoreDropdownOpen(false);
  }, [pathname]);

  // Click outside and Escape handler for More dropdown with focus restoration
  useEffect(() => {
    if (!moreDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        moreDropdownRef.current &&
        !moreDropdownRef.current.contains(event.target as Node)
      ) {
        setMoreDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMoreDropdownOpen(false);
        moreBtnRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moreDropdownOpen]);

  // Keyboard navigation within More dropdown
  const handleMoreMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')
    );
    if (!items.length) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIndex = currentIndex === -1 || currentIndex === items.length - 1 ? 0 : currentIndex + 1;
      items[nextIndex]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
      items[prevIndex]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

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
          <Link
            href="/"
            className="nav__logo"
            aria-label="SkillOS Labs Inc — home"
            style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
          >
            <Image
              src="/icon.jpg"
              alt="SkillOS Labs Inc Icon"
              width={30}
              height={30}
              style={{ borderRadius: "6px" }}
            />
            <span>
              Skill<span className="nav__logo--accent">OS</span>
            </span>
          </Link>

          {/* Desktop Navigation Links (Left-Aligned, Space-Optimized) */}
          <nav className="nav__links" aria-label="Main navigation">
            {PRIMARY_NAV_LINKS.map(({ href, label, section }) => {
              const active = pathname === href || pathname.startsWith(href + "/");
              return (
                <Link
                  key={href}
                  href={href}
                  id={`nav-link-${label.toLowerCase().replace(/\s/g, "-")}`}
                  aria-current={active ? "page" : undefined}
                  className={`nav__link ${active ? "nav__link--active" : ""}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                    padding: "6px 11px",
                    borderRadius: "var(--radius-sm)",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span>{label}</span>
                  {section && <NavigationNewBadge section={section} />}
                </Link>
              );
            })}

            {/* Desktop More ▾ Dropdown */}
            <div
              ref={moreDropdownRef}
              style={{ position: "relative", display: "inline-block" }}
            >
              <button
                ref={moreBtnRef}
                type="button"
                id="nav-more-dropdown-btn"
                aria-expanded={moreDropdownOpen}
                aria-haspopup="menu"
                aria-controls="nav-more-menu"
                onClick={() => setMoreDropdownOpen((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMoreDropdownOpen(true);
                  }
                }}
                className={`nav__link ${isSecondaryActive ? "nav__link--active" : ""}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                  padding: "6px 11px",
                  borderRadius: "var(--radius-sm)",
                  background: moreDropdownOpen || isSecondaryActive ? "var(--surface-2)" : "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                <span>More</span>
                <CaretDown
                  size={13}
                  style={{
                    transform: moreDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                    transition: "transform 0.15s ease",
                  }}
                />
              </button>

              {moreDropdownOpen && (
                <div
                  id="nav-more-menu"
                  className="nav__dropdown-menu"
                  role="menu"
                  aria-orientation="vertical"
                  aria-labelledby="nav-more-dropdown-btn"
                  onKeyDown={handleMoreMenuKeyDown}
                >
                  {SECONDARY_NAV_LINKS.map(({ href, label, icon, section }) => {
                    const active = pathname === href || pathname.startsWith(href + "/");
                    return (
                      <Link
                        key={href}
                        href={href}
                        role="menuitem"
                        className="nav__dropdown-item"
                        style={{
                          background: active ? "var(--surface-2)" : undefined,
                          color: active ? "var(--text-primary)" : undefined,
                        }}
                        onClick={() => setMoreDropdownOpen(false)}
                      >
                        {icon}
                        <span>{label}</span>
                        {section && <NavigationNewBadge section={section} />}
                      </Link>
                    );
                  })}

                  {isAdmin && (
                    <Link
                      href="/admin"
                      role="menuitem"
                      className="nav__dropdown-item"
                      style={{
                        background: pathname.startsWith("/admin") ? "var(--surface-2)" : undefined,
                        color: pathname.startsWith("/admin") ? "var(--text-primary)" : undefined,
                      }}
                      onClick={() => setMoreDropdownOpen(false)}
                    >
                      <Shield size={15} />
                      <span>Admin</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </nav>

          {/* Action buttons */}
          <div className="nav__actions">
            <button
              className="btn btn--secondary btn--sm"
              onClick={() => setMcpModalOpen(true)}
              id="nav-connect-ide-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              title="Connect SkillOS to Antigravity, Claude, Cursor, or any AI tool via MCP"
            >
              <Terminal size={14} />
              <span>Connect IDE</span>
            </button>

            <ThemeToggle />

            {status === "loading" ? (
              <div
                className="skeleton"
                style={{ width: 80, height: 34, borderRadius: "var(--radius-md)" }}
              />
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
                    <User size={15} />
                  )}
                  <span
                    style={{
                      maxWidth: 80,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {session.user?.name?.split(" ")[0] || "Profile"}
                  </span>
                </Link>

                <Link
                  href="/dashboard"
                  className="btn btn--secondary btn--sm"
                  id="nav-dashboard-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <User size={14} />
                  <span>Dashboard</span>
                </Link>

                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => signOut({ callbackUrl: "/" })}
                  id="nav-signout-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <SignOut size={14} />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="btn btn--ghost btn--sm"
                  id="nav-signin-btn"
                >
                  Sign in
                </Link>
                <Link
                  href="/pricing"
                  className="btn btn--primary btn--sm"
                  id="nav-upgrade-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <span>Get started free</span>
                  <ArrowSquareOut size={13} />
                </Link>
              </>
            )}

            {/* Mobile hamburger toggle */}
            {!isDashboardRoute && (
              <button
                ref={mobileToggleRef}
                className="nav__mobile-toggle"
                aria-label={mobileOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileOpen}
                aria-controls="mobile-menu"
                onClick={() => setMobileOpen((o) => !o)}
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
                {mobileOpen ? <X size={18} /> : <List size={18} />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Mobile Drawer ────────────────────────────────────────── */}
      {mobileOpen && !isDashboardRoute && (
        <nav
          ref={mobileMenuRef}
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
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
          {ALL_MOBILE_LINKS.map(({ href, label, icon, section }) => (
            <Link
              key={href}
              href={href}
              className="btn btn--secondary"
              onClick={() => setMobileOpen(false)}
              style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
            >
              {icon}
              <span>{label}</span>
              {section && <NavigationNewBadge section={section} />}
            </Link>
          ))}

          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setMobileOpen(false);
              setMcpModalOpen(true);
            }}
            style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
          >
            <Terminal size={16} />
            <span>Connect IDE</span>
          </button>

          <hr
            style={{
              borderColor: "var(--border-subtle)",
              margin: "var(--space-2) 0",
            }}
          />

          {session ? (
            <>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="btn btn--secondary"
                  onClick={() => setMobileOpen(false)}
                  style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
                >
                  <Shield size={16} />
                  <span>Admin</span>
                </Link>
              )}
              <Link
                href="/dashboard"
                className="btn btn--secondary"
                onClick={() => setMobileOpen(false)}
                style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
              >
                <User size={16} />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/dashboard/profile"
                className="btn btn--secondary"
                onClick={() => setMobileOpen(false)}
                style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
              >
                <User size={16} />
                <span>Profile & Settings</span>
              </Link>
              <button
                className="btn btn--ghost"
                onClick={() => {
                  signOut({ callbackUrl: "/" });
                  setMobileOpen(false);
                }}
                style={{ justifyContent: "flex-start", gap: 10, height: 48 }}
              >
                <SignOut size={16} />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="btn btn--primary"
              onClick={() => setMobileOpen(false)}
              style={{ height: 48 }}
            >
              Get started free →
            </Link>
          )}
        </nav>
      )}

      {/* Responsive adjustments */}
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

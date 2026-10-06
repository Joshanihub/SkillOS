"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Sparkles, ArrowRight, X, ExternalLink } from "lucide-react";

interface ChangelogEntrySummary {
  id: string;
  version: string;
  title: string;
  type: string;
  description: string;
  releaseDate: string;
}

interface ChangelogNavBadgeProps {
  section: string;
  daysThreshold?: number;
}

/**
 * ChangelogNavBadge — Dynamic, interactive release notification badge.
 * Instead of a dead static text pill, clicking or focusing opens a live popover
 * detailing the latest release, what changed, and direct navigation to the new content.
 */
export function ChangelogNavBadge({ section, daysThreshold = 14 }: ChangelogNavBadgeProps): React.JSX.Element | null {
  const [latestEntry, setLatestEntry] = useState<ChangelogEntrySummary | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const badgeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/changelog?section=${encodeURIComponent(section)}&limit=1`,
          { signal: controller.signal }
        );
        if (!response.ok) return;
        const payload = (await response.json()) as { entries?: ChangelogEntrySummary[] };
        const latest = payload.entries?.[0];
        if (!latest) return;

        const isRecent = new Date(latest.releaseDate).getTime() > Date.now() - daysThreshold * 86_400_000;
        const seenId = typeof window !== "undefined" ? localStorage.getItem(`skillos-badge-seen-${section}`) : null;
        
        if (isRecent && seenId !== latest.id) {
          setLatestEntry(latest);
        }
      } catch {
        // Fails closed gracefully
      }
    })();
    return () => controller.abort();
  }, [section, daysThreshold]);

  // Click outside to close and Escape handler with focus restoration
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        badgeBtnRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleDismiss = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (latestEntry && typeof window !== "undefined") {
      try {
        localStorage.setItem(`skillos-badge-seen-${section}`, latestEntry.id);
      } catch {
        // Storage restricted
      }
    }
    setIsDismissed(true);
    setIsOpen(false);
    badgeBtnRef.current?.focus();
  };

  if (!latestEntry || isDismissed) return null;

  return (
    <div
      ref={popoverRef}
      style={{ position: "relative", display: "inline-flex", alignItems: "center" }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={badgeBtnRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls={`changelog-popover-${section}`}
        aria-label={`What's new in ${section}: v${latestEntry.version}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "3px",
          padding: "1px 6px",
          borderRadius: "9999px",
          fontSize: "10px",
          fontWeight: 700,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          background: "color-mix(in srgb, var(--accent) 18%, transparent)",
          color: "var(--accent)",
          border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)",
          cursor: "pointer",
          lineHeight: 1.2,
          transition: "all 0.15s ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = "color-mix(in srgb, var(--accent) 28%, transparent)";
          e.currentTarget.style.transform = "scale(1.05)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = "color-mix(in srgb, var(--accent) 18%, transparent)";
          e.currentTarget.style.transform = "scale(1)";
        }}
      >
        <span
          style={{
            width: "5px",
            height: "5px",
            borderRadius: "50%",
            backgroundColor: "var(--accent)",
            display: "inline-block",
            animation: "pulse 2s infinite",
          }}
        />
        New
      </button>

      {/* Floating What's New Popover */}
      {isOpen && (
        <div
          id={`changelog-popover-${section}`}
          role="dialog"
          aria-modal="false"
          aria-label={`New updates in ${section}`}
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            left: "50%",
            transform: "translateX(-50%)",
            width: "280px",
            padding: "14px",
            borderRadius: "12px",
            background: "var(--bg-surface, #18181b)",
            border: "1px solid var(--border-default, #27272a)",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.45)",
            zIndex: 1000,
            color: "var(--text-primary)",
            textAlign: "left",
            cursor: "default",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11px",
                fontWeight: 700,
                color: "var(--accent)",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              <Sparkles size={12} />
              {section} Update · v{latestEntry.version}
            </span>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close notification"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-tertiary)",
                cursor: "pointer",
                padding: "2px",
                display: "inline-flex",
              }}
            >
              <X size={14} />
            </button>
          </div>

          <h4
            style={{
              fontSize: "13px",
              fontWeight: 600,
              lineHeight: 1.3,
              marginBottom: "6px",
              color: "var(--text-primary)",
            }}
          >
            {latestEntry.title}
          </h4>

          <p
            style={{
              fontSize: "12px",
              lineHeight: 1.4,
              color: "var(--text-secondary)",
              marginBottom: "12px",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {latestEntry.description}
          </p>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <Link
              href="/changelog"
              onClick={() => setIsOpen(false)}
              style={{
                fontSize: "11px",
                fontWeight: 600,
                color: "var(--accent)",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                textDecoration: "none",
              }}
            >
              See full release
              <ArrowRight size={11} />
            </Link>
            <button
              type="button"
              onClick={handleDismiss}
              style={{
                fontSize: "11px",
                background: "transparent",
                border: "none",
                color: "var(--text-tertiary)",
                cursor: "pointer",
                padding: "2px 6px",
              }}
            >
              Mark as read
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

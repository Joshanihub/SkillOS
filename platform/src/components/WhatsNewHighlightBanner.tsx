"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, ArrowRight, X } from "lucide-react";

interface ChangelogHighlightEntry {
  id: string;
  version: string;
  title: string;
  description: string;
  releaseDate: string;
  type: string;
}

interface WhatsNewHighlightBannerProps {
  section: string;
  daysThreshold?: number;
}

/**
 * WhatsNewHighlightBanner — In-page dynamic announcement card.
 * Answers the user mandate: "Show where the new content is too from the updates
 * like other companies do it, instead of redundant navbar alone."
 */
export function WhatsNewHighlightBanner({
  section,
  daysThreshold = 21,
}: WhatsNewHighlightBannerProps): React.JSX.Element | null {
  const [entry, setEntry] = useState<ChangelogHighlightEntry | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/changelog?section=${encodeURIComponent(section)}&limit=1`,
          { signal: controller.signal }
        );
        if (!response.ok) return;
        const payload = (await response.json()) as { entries?: ChangelogHighlightEntry[] };
        const latest = payload.entries?.[0];
        if (!latest) return;

        const isRecent =
          new Date(latest.releaseDate).getTime() > Date.now() - daysThreshold * 86_400_000;
        const alreadySeen =
          typeof window !== "undefined"
            ? localStorage.getItem(`skillos-banner-seen-${latest.id}`) === "true" ||
              localStorage.getItem(`skillos-banner-dismissed-${latest.id}`) === "true"
            : false;

        // Display only if recent and hasn't been viewed yet
        if (isRecent && !alreadySeen) {
          setEntry(latest);
          setVisible(true);

          // Mark as viewed so it disappears after this visit
          try {
            localStorage.setItem(`skillos-banner-seen-${latest.id}`, "true");
          } catch {
            // Privacy mode safety
          }
        }
      } catch {
        // Fails closed gracefully
      }
    })();
    return () => controller.abort();
  }, [section, daysThreshold]);

  const handleDismiss = () => {
    if (entry && typeof window !== "undefined") {
      try {
        localStorage.setItem(`skillos-banner-dismissed-${entry.id}`, "true");
        localStorage.setItem(`skillos-banner-seen-${entry.id}`, "true");
      } catch {
        // Privacy mode safety
      }
    }
    setVisible(false);
  };

  const handleJumpToFeature = () => {
    // Attempt to locate matching target in the section
    const targetId = `section-${section.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
    const element = document.getElementById(targetId) || document.querySelector(`[data-section="${section}"]`);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.classList.add("skillos-spotlight-highlight");
      setTimeout(() => element.classList.remove("skillos-spotlight-highlight"), 2500);
    }
  };

  if (!visible || !entry) return null;

  // Simplify technical jargon for user clarity
  const simpleSummary = entry.description
    .replace(/^This patch\s+/i, "")
    .replace(/\b(Ed25519|AST|gRPC|worker threads|SSRF|monotonicity)\b/gi, "security check")
    .slice(0, 140);

  return (
    <aside
      role="region"
      aria-label={`Latest update in ${section}`}
      style={{
        margin: "0 0 1.5rem 0",
        padding: "14px 18px",
        borderRadius: "12px",
        background: "radial-gradient(ellipse at 10% 50%, color-mix(in srgb, var(--accent) 12%, transparent), var(--bg-surface))",
        border: "1px solid color-mix(in srgb, var(--accent) 30%, var(--border-default))",
        boxShadow: "0 4px 16px rgba(0, 0, 0, 0.08)",
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        animation: "fadeIn 0.25s ease-out",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 8px",
              borderRadius: "9999px",
              fontSize: "11px",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              background: "var(--accent)",
              color: "#fff",
            }}
          >
            <Sparkles size={11} />
            Updated
          </span>
          <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)" }}>
            📍 In this section: <strong style={{ color: "var(--text-primary)" }}>{entry.title}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss this update notification"
          style={{
            background: "transparent",
            border: "none",
            color: "var(--text-tertiary)",
            cursor: "pointer",
            padding: "4px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "6px",
            transition: "color 0.15s, background-color 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = "var(--text-primary)";
            e.currentTarget.style.backgroundColor = "var(--surface-2)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = "var(--text-tertiary)";
            e.currentTarget.style.backgroundColor = "transparent";
          }}
        >
          <X size={15} />
        </button>
      </div>

      <div>
        <p
          style={{
            fontSize: "13px",
            lineHeight: 1.45,
            color: "var(--text-secondary)",
            margin: 0,
            maxWidth: "75ch",
          }}
        >
          {simpleSummary}{simpleSummary.endsWith(".") ? "" : "..."}
        </p>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "14px", paddingTop: "2px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleJumpToFeature}
          style={{
            fontSize: "12px",
            fontWeight: 600,
            color: "var(--accent)",
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          Jump to updated feature ↓
        </button>

        <Link
          href={`/changelog#${entry.version}`}
          style={{
            fontSize: "12px",
            fontWeight: 500,
            color: "var(--text-tertiary)",
            display: "inline-flex",
            alignItems: "center",
            gap: "3px",
            textDecoration: "none",
          }}
        >
          See details in Changelog
          <ArrowRight size={12} />
        </Link>

        <span style={{ fontSize: "11px", color: "var(--text-tertiary)", marginLeft: "auto" }}>
          Notice disappears after first visit
        </span>
      </div>
    </aside>
  );
}

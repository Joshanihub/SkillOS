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
        const dismissed =
          typeof window !== "undefined"
            ? localStorage.getItem(`skillos-banner-dismissed-${latest.id}`) === "true"
            : false;

        if (isRecent && !dismissed) {
          setEntry(latest);
          setVisible(true);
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
      } catch {
        // Privacy mode safety
      }
    }
    setVisible(false);
  };

  if (!visible || !entry) return null;

  return (
    <aside
      role="region"
      aria-label={`Latest updates in ${section}`}
      style={{
        margin: "0 0 2rem 0",
        padding: "16px 20px",
        borderRadius: "14px",
        background: "radial-gradient(ellipse at 10% 50%, color-mix(in srgb, var(--accent) 15%, transparent), var(--bg-surface))",
        border: "1px solid color-mix(in srgb, var(--accent) 30%, var(--border-default))",
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.12)",
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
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
              letterSpacing: "0.06em",
              background: "var(--accent)",
              color: "#fff",
            }}
          >
            <Sparkles size={12} />
            New in v{entry.version}
          </span>
          <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
            {new Date(entry.releaseDate).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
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
          <X size={16} />
        </button>
      </div>

      <div>
        <h3
          style={{
            fontSize: "15px",
            fontWeight: 600,
            margin: "0 0 4px 0",
            color: "var(--text-primary)",
            lineHeight: 1.3,
          }}
        >
          {entry.title}
        </h3>
        <p
          style={{
            fontSize: "13px",
            lineHeight: 1.5,
            color: "var(--text-secondary)",
            margin: 0,
            maxWidth: "75ch",
          }}
        >
          {entry.description}
        </p>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "16px", paddingTop: "4px" }}>
        <Link
          href={`/changelog#${entry.version}`}
          style={{
            fontSize: "12px",
            fontWeight: 600,
            color: "var(--accent)",
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            textDecoration: "none",
          }}
        >
          View Release Notes & Technical Architecture
          <ArrowRight size={13} />
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          style={{
            fontSize: "12px",
            background: "transparent",
            border: "none",
            color: "var(--text-tertiary)",
            cursor: "pointer",
            padding: "0",
            textDecoration: "underline",
          }}
        >
          Dismiss
        </button>
      </div>
    </aside>
  );
}

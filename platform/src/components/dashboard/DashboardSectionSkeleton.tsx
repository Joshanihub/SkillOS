import React from "react";

interface DashboardSectionSkeletonProps {
  titleWidth?: string;
  subtitleWidth?: string;
  statCards?: number;
  rows?: number;
  cardsLayout?: "list" | "grid-2" | "grid-3";
  hasFilterRow?: boolean;
  hasActionBar?: boolean;
}

export function DashboardSectionSkeleton({
  titleWidth = "260px",
  subtitleWidth = "420px",
  statCards = 3,
  rows = 4,
  cardsLayout = "list",
  hasFilterRow = true,
  hasActionBar = true,
}: DashboardSectionSkeletonProps): React.JSX.Element {
  return (
    <div
      style={{
        flex: "1 1 auto",
        minHeight: "calc(100dvh - var(--header-height, 64px) - 40px)",
        width: "100%",
        padding: "var(--space-8) var(--space-6)",
        maxWidth: "1280px",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-6)",
        boxSizing: "border-box",
      }}
      aria-busy="true"
      aria-label="Loading page content"
    >
      {/* Top Header skeleton */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-4)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <div
            style={{
              width: titleWidth,
              height: "32px",
              background: "var(--surface-2)",
              borderRadius: "var(--radius-md)",
              animation: "pulse 1.6s infinite",
            }}
          />
          <div
            style={{
              width: subtitleWidth,
              maxWidth: "100%",
              height: "16px",
              background: "var(--surface-2)",
              borderRadius: "var(--radius-sm)",
              opacity: 0.6,
              animation: "pulse 1.6s infinite 0.1s",
            }}
          />
        </div>
        {hasActionBar && (
          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <div
              style={{
                width: "110px",
                height: "38px",
                background: "var(--surface-2)",
                borderRadius: "var(--radius-md)",
                animation: "pulse 1.6s infinite 0.2s",
              }}
            />
          </div>
        )}
      </div>

      {/* Stats summary row if configured */}
      {statCards > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(auto-fit, minmax(200px, 1fr))`,
            gap: "var(--space-4)",
          }}
        >
          {Array.from({ length: statCards }).map((_, i) => (
            <div
              key={i}
              style={{
                padding: "var(--space-4) var(--space-5)",
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-lg)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-2)",
                animation: `pulse 1.6s infinite ${i * 0.1}s`,
              }}
            >
              <div style={{ width: "80px", height: "12px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
              <div style={{ width: "120px", height: "24px", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }} />
            </div>
          ))}
        </div>
      )}

      {/* Filter / Search Bar skeleton */}
      {hasFilterRow && (
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ width: "240px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.2s" }} />
          <div style={{ width: "140px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.25s" }} />
          <div style={{ flex: 1, minWidth: "160px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.3s" }} />
        </div>
      )}

      {/* Main card or items grid skeleton */}
      {cardsLayout === "list" ? (
        <div
          style={{
            flex: 1,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-xl)",
            padding: "var(--space-6)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-3)",
            animation: "pulse 1.8s infinite 0.3s",
          }}
        >
          {Array.from({ length: rows }).map((_, r) => (
            <div
              key={r}
              style={{
                height: "64px",
                borderRadius: "var(--radius-md)",
                background: "var(--surface-1)",
                border: "1px solid var(--border-subtle)",
                animation: `pulse 1.6s infinite ${r * 0.12}s`,
              }}
            />
          ))}
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: cardsLayout === "grid-3" ? "repeat(auto-fill, minmax(320px, 1fr))" : "repeat(auto-fill, minmax(420px, 1fr))",
            gap: "var(--space-4)",
          }}
        >
          {Array.from({ length: rows }).map((_, r) => (
            <div
              key={r}
              style={{
                height: "140px",
                borderRadius: "var(--radius-lg)",
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                animation: `pulse 1.6s infinite ${r * 0.12}s`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}


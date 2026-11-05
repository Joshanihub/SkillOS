import React from "react";

export default function ChangelogLoading() {
  return (
    <div
      className="container section"
      style={{
        flex: "1 1 auto",
        minHeight: "calc(100dvh - var(--header-height, 64px) - 40px)",
        boxSizing: "border-box",
      }}
      aria-busy="true"
      aria-label="Loading changelog"
    >
      {/* Header skeleton */}
      <div style={{ maxWidth: "720px", marginBottom: "var(--space-8)", display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <div style={{ width: "120px", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", animation: "pulse 1.6s infinite" }} />
        <div style={{ width: "240px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.1s" }} />
        <div style={{ width: "100%", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6, animation: "pulse 1.6s infinite 0.2s" }} />
        <div style={{ width: "85%", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6, animation: "pulse 1.6s infinite 0.25s" }} />
      </div>

      {/* Controls / View Mode Bar skeleton */}
      <div style={{ display: "flex", gap: "var(--space-3)", marginBottom: "var(--space-6)" }}>
        <div style={{ width: "140px", height: "38px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.15s" }} />
        <div style={{ width: "100px", height: "38px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.2s" }} />
      </div>

      {/* Entry Cards List skeleton */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={{
              padding: "var(--space-6)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
              animation: `pulse 1.6s infinite ${i * 0.15}s`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ width: "180px", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
              <div style={{ width: "90px", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
            </div>
            <div style={{ width: "70%", height: "24px", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }} />
            <div style={{ width: "100%", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.7 }} />
            <div style={{ width: "90%", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.7 }} />
          </div>
        ))}
      </div>
    </div>
  );
}


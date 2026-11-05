import React from "react";

export default function CommunityLoading() {
  return (
    <div
      style={{
        flex: "1 1 auto",
        minHeight: "calc(100dvh - var(--header-height, 64px) - 40px)",
        width: "100%",
        padding: "var(--space-12) var(--space-6)",
        maxWidth: "1200px",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-8)",
        boxSizing: "border-box",
      }}
      aria-busy="true"
      aria-label="Loading community page"
    >
      {/* Hero skeleton */}
      <div style={{ maxWidth: "720px", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <div style={{ width: "120px", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", animation: "pulse 1.6s infinite" }} />
        <div style={{ width: "320px", height: "40px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite 0.1s" }} />
        <div style={{ width: "100%", height: "18px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6, animation: "pulse 1.6s infinite 0.2s" }} />
        <div style={{ width: "85%", height: "18px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6, animation: "pulse 1.6s infinite 0.25s" }} />
      </div>

      {/* Metrics Grid skeleton */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-4)" }}>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={{
              padding: "var(--space-5)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-2)",
              animation: `pulse 1.6s infinite ${i * 0.1}s`,
            }}
          >
            <div style={{ width: "90px", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
            <div style={{ width: "70px", height: "32px", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }} />
            <div style={{ width: "100%", height: "12px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.5 }} />
          </div>
        ))}
      </div>

      {/* Content Section cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "var(--space-6)" }}>
        {[1, 2].map((i) => (
          <div
            key={i}
            style={{
              padding: "var(--space-6)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-4)",
              minHeight: "220px",
              animation: `pulse 1.6s infinite ${i * 0.15}s`,
            }}
          >
            <div style={{ width: "60%", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
            <div style={{ width: "100%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6 }} />
            <div style={{ width: "90%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6 }} />
            <div style={{ width: "80%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6 }} />
          </div>
        ))}
      </div>
    </div>
  );
}


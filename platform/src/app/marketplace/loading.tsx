export default function MarketplaceLoading(): React.JSX.Element {
  return (
    <div
      className="container section"
      style={{
        minHeight: "calc(100svh - 64px)"
      }}
    >
      <div className="skeleton" style={{ width: 220, height: 32, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
      <div className="skeleton" style={{ width: 400, height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
      {/* Filter bar skeleton */}
      <div style={{ display: "flex", gap: "var(--space-3)", marginBottom: "var(--space-6)" }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ width: 100, height: 36, borderRadius: "var(--radius-xl)" }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-4)" }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 200, borderRadius: "var(--radius-lg)" }} />
        ))}
      </div>
    </div>
  );
}

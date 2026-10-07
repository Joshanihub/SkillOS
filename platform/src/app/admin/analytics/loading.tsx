export default function AnalyticsLoading(): React.JSX.Element {
  return (
    <div style={{ display: "flex", height: "100%", minHeight: "calc(100vh - 5rem)" }}>
      {/* Sidebar skeleton */}
      <aside style={{ width: 220, borderRight: "1px solid var(--surface-2)", padding: "var(--space-6) var(--space-4)", flexShrink: 0 }}>
        <div className="skeleton" style={{ width: 80, height: 14, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-6)" }} />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ width: "100%", height: 36, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
        ))}
      </aside>
      {/* Main content skeleton */}
      <div style={{ flex: 1, padding: "var(--space-8)" }}>
        {/* Header */}
        <div className="skeleton" style={{ width: 160, height: 28, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: 400, height: 16, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
        
        {/* Date range selector */}
        <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-6)" }}>
          <div className="skeleton" style={{ width: 80, height: 36, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 80, height: 36, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 80, height: 36, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 100, height: 36, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 120, height: 36, borderRadius: "var(--radius-md)", marginLeft: "auto" }} />
        </div>
        
        {/* Three chart area skeletons */}
        <div style={{ display: "grid", gap: "var(--space-6)", marginBottom: "var(--space-8)" }}>
          <div className="skeleton" style={{ width: "100%", height: 280, borderRadius: "var(--radius-lg)" }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-6)" }}>
            <div className="skeleton" style={{ width: "100%", height: 280, borderRadius: "var(--radius-lg)" }} />
            <div className="skeleton" style={{ width: "100%", height: 280, borderRadius: "var(--radius-lg)" }} />
          </div>
        </div>
        
        {/* Summary stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "var(--space-4)" }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 100, borderRadius: "var(--radius-lg)" }} />
          ))}
        </div>
      </div>
    </div>
  );
}

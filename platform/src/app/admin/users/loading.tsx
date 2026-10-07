export default function UsersLoading(): React.JSX.Element {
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
        <div className="skeleton" style={{ width: 200, height: 28, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: 350, height: 16, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-6)" }} />
        
        {/* Filters and search */}
        <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
          <div className="skeleton" style={{ width: 240, height: 40, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 140, height: 40, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 120, height: 40, borderRadius: "var(--radius-md)", marginLeft: "auto" }} />
        </div>
        
        {/* Table skeleton with 5 rows */}
        <div style={{ border: "1px solid var(--surface-2)", borderRadius: "var(--radius-lg)", overflow: "hidden" }}>
          {/* Table header */}
          <div style={{ display: "flex", gap: "var(--space-4)", padding: "var(--space-4)", borderBottom: "1px solid var(--surface-2)", background: "var(--surface-1)" }}>
            <div className="skeleton" style={{ width: 150, height: 14, borderRadius: "var(--radius-sm)" }} />
            <div className="skeleton" style={{ width: 200, height: 14, borderRadius: "var(--radius-sm)" }} />
            <div className="skeleton" style={{ width: 100, height: 14, borderRadius: "var(--radius-sm)" }} />
            <div className="skeleton" style={{ width: 80, height: 14, borderRadius: "var(--radius-sm)" }} />
            <div className="skeleton" style={{ width: 100, height: 14, borderRadius: "var(--radius-sm)" }} />
          </div>
          {/* Table rows */}
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ display: "flex", gap: "var(--space-4)", padding: "var(--space-4)", borderBottom: i < 4 ? "1px solid var(--surface-2)" : "none" }}>
              <div className="skeleton" style={{ width: 150, height: 16, borderRadius: "var(--radius-sm)" }} />
              <div className="skeleton" style={{ width: 200, height: 16, borderRadius: "var(--radius-sm)" }} />
              <div className="skeleton" style={{ width: 100, height: 16, borderRadius: "var(--radius-sm)" }} />
              <div className="skeleton" style={{ width: 80, height: 16, borderRadius: "var(--radius-sm)" }} />
              <div className="skeleton" style={{ width: 100, height: 16, borderRadius: "var(--radius-sm)" }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

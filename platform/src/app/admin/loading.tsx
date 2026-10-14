export default function AdminLoading(): React.JSX.Element {
  return (
    <div style={{ display: "flex", flex: "1 1 auto", width: "100%", height: "100%", minHeight: "calc(100vh - 5rem)" }}>
      {/* Sidebar skeleton */}
      <aside style={{ width: 220, borderRight: "1px solid var(--surface-2)", padding: "var(--space-6) var(--space-4)", flexShrink: 0 }}>
        <div className="skeleton" style={{ width: 80, height: 14, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-6)" }} />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ width: "100%", height: 36, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
        ))}
      </aside>
      {/* Main skeleton */}
      <div style={{ flex: 1, padding: "var(--space-8)" }}>
        <div className="skeleton" style={{ width: 240, height: 28, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: 400, height: 16, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "var(--space-4)", marginBottom: "var(--space-8)" }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 80, borderRadius: "var(--radius-lg)" }} />
          ))}
        </div>
        <div className="skeleton" style={{ width: "100%", height: 320, borderRadius: "var(--radius-lg)" }} />
      </div>
    </div>
  );
}

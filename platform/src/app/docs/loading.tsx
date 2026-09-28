export default function DocsLoading(): React.JSX.Element {
  return (
    <div style={{ display: "flex", minHeight: "calc(100vh - 5rem)" }}>
      {/* Sidebar */}
      <aside style={{ width: 260, borderRight: "1px solid var(--surface-2)", padding: "var(--space-6) var(--space-4)", flexShrink: 0 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ width: `${70 + Math.floor(Math.random() * 30)}%`, height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-3)" }} />
        ))}
      </aside>
      {/* Content */}
      <div role="status" aria-label="Loading documentation" style={{ flex: 1, padding: "var(--space-10) var(--space-8)", maxWidth: 780 }}>
        <div className="skeleton" style={{ width: 280, height: 36, borderRadius: "var(--radius-md)", marginBottom: "var(--space-4)" }} />
        <div className="skeleton" style={{ width: "100%", height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: "90%", height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: "80%", height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
        <div className="skeleton" style={{ width: "100%", height: 180, borderRadius: "var(--radius-lg)", marginBottom: "var(--space-6)" }} />
        <div className="skeleton" style={{ width: "100%", height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-2)" }} />
        <div className="skeleton" style={{ width: "85%", height: 18, borderRadius: "var(--radius-sm)" }} />
      </div>
    </div>
  );
}

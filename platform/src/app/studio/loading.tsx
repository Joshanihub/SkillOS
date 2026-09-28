export default function StudioLoading(): React.JSX.Element {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: "calc(100vh - 5rem)" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid var(--surface-2)", padding: "var(--space-8)", textAlign: "center" }}>
        <div className="skeleton" style={{ width: 60, height: 60, borderRadius: "50%", margin: "0 auto var(--space-4)" }} />
        <div className="skeleton" style={{ width: 220, height: 28, borderRadius: "var(--radius-md)", margin: "0 auto var(--space-3)" }} />
        <div className="skeleton" style={{ width: 380, height: 18, borderRadius: "var(--radius-sm)", margin: "0 auto" }} />
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "var(--space-8)" }}>
        <div className="skeleton" style={{ width: 240, height: 56, borderRadius: "var(--radius-xl)" }} />
      </div>
    </div>
  );
}

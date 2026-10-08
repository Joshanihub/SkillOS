export default function ConnectorsLoading(): React.JSX.Element {
  return (
    <div
      className="container section"
      style={{
        minHeight: "calc(100svh - 64px)"
      }}
    >
      <div className="skeleton" style={{ width: 200, height: 32, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
      <div className="skeleton" style={{ width: 380, height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "var(--space-4)" }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 160, borderRadius: "var(--radius-lg)" }} />
        ))}
      </div>
    </div>
  );
}

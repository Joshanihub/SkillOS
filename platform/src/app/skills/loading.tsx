export default function SkillsLoading(): React.JSX.Element {
  return (
    <div
      className="container section"
      style={{
        minHeight: "calc(100svh - 64px)"
      }}
    >
      <div className="skeleton" style={{ width: 180, height: 32, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
      <div className="skeleton" style={{ width: "min(340px, 90%)", height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: "var(--space-4)" }}>
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 180, borderRadius: "var(--radius-lg)" }} />
        ))}
      </div>
    </div>
  );
}

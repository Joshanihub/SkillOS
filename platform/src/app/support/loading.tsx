export default function SupportLoading(): React.JSX.Element {
  return (
    <div
      className="container section"
      style={{
        minHeight: "calc(100svh - 64px)"
      }}
    >
      <div className="skeleton" style={{ width: 240, height: 32, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
      <div className="skeleton" style={{ width: 420, height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />

      {/* Form skeleton */}
      <div
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-xl)",
          padding: "var(--space-8)",
          marginBottom: "var(--space-8)"
        }}
      >
        <div className="skeleton" style={{ width: "100%", height: 44, borderRadius: "var(--radius-md)", marginBottom: "var(--space-4)" }} />
        <div className="skeleton" style={{ width: "100%", height: 120, borderRadius: "var(--radius-md)", marginBottom: "var(--space-4)" }} />
        <div style={{ display: "flex", gap: "var(--space-3)" }}>
          <div className="skeleton" style={{ width: 120, height: 44, borderRadius: "var(--radius-md)" }} />
          <div className="skeleton" style={{ width: 120, height: 44, borderRadius: "var(--radius-md)" }} />
        </div>
      </div>

      {/* Tickets skeleton */}
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="skeleton"
          style={{
            width: "100%",
            height: 140,
            borderRadius: "var(--radius-lg)",
            marginBottom: "var(--space-4)"
          }}
        />
      ))}
    </div>
  );
}

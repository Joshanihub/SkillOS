export default function AnswersLoading(): React.JSX.Element {
  return (
    <div
      className="container section"
      style={{
        minHeight: "calc(100svh - 64px)"
      }}
    >
      <div className="skeleton" style={{ width: 200, height: 32, borderRadius: "var(--radius-md)", marginBottom: "var(--space-2)" }} />
      <div className="skeleton" style={{ width: 360, height: 18, borderRadius: "var(--radius-sm)", marginBottom: "var(--space-8)" }} />
      <div className="skeleton" style={{ width: "100%", height: 56, borderRadius: "var(--radius-xl)", marginBottom: "var(--space-8)" }} />
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="skeleton" style={{ width: "100%", height: 120, borderRadius: "var(--radius-lg)", marginBottom: "var(--space-4)" }} />
      ))}
    </div>
  );
}

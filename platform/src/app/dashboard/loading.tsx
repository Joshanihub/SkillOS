export default function DashboardLoading() {
  return (
    <div
      style={{
        flex: "1 1 auto",
        minHeight: "calc(100dvh - 5rem)",
        width: "100%",
        padding: "var(--space-10) var(--space-6)",
        maxWidth: "1440px",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-6)",
        boxSizing: "border-box",
      }}
    >
      {/* Dashboard Top bar skeleton */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-4)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <div style={{ width: "240px", height: "32px", background: "var(--surface-2)", borderRadius: "var(--radius-md)", animation: "pulse 1.6s infinite" }} />
          <div style={{ width: "380px", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6, animation: "pulse 1.6s infinite" }} />
        </div>
        <div style={{ display: "flex", gap: "var(--space-3)" }}>
          <div style={{ width: "110px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-lg)", animation: "pulse 1.6s infinite" }} />
          <div style={{ width: "130px", height: "36px", background: "var(--surface-2)", borderRadius: "var(--radius-lg)", animation: "pulse 1.6s infinite" }} />
        </div>
      </div>

      {/* Stats summary row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-4)" }}>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={{
              padding: "var(--space-5)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
              animation: `pulse 1.6s infinite ${i * 0.1}s`,
            }}
          >
            <div style={{ width: "70px", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
            <div style={{ width: "100px", height: "28px", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }} />
          </div>
        ))}
      </div>

      {/* Main card skeleton */}
      <div
        style={{
          flex: 1,
          minHeight: "400px",
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-2xl)",
          padding: "var(--space-8)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-4)",
          animation: "pulse 1.8s infinite 0.3s",
        }}
      >
        <div style={{ width: "180px", height: "22px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
        <div style={{ width: "100%", height: "1px", background: "var(--border-subtle)", margin: "var(--space-2) 0" }} />
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", flex: 1 }}>
          {[1, 2, 3, 4].map((row) => (
            <div
              key={row}
              style={{
                height: "56px",
                borderRadius: "var(--radius-lg)",
                background: "var(--surface-1)",
                border: "1px solid var(--border-subtle)",
                animation: `pulse 1.6s infinite ${row * 0.15}s`,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

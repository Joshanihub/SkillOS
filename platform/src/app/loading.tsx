export default function GlobalLoading() {
  return (
    <div
      style={{
        /* flex-grow fills the entire #main-content column so the footer
           never jumps up during Next.js Suspense page transitions. */
        flex: "1 1 auto",
        minHeight: "calc(100dvh - 5rem)",
        width: "100%",
        padding: "clamp(var(--space-6), 4vw, var(--space-12)) clamp(var(--space-4), 3vw, var(--space-6))",
        maxWidth: "1440px",
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-8)",
        boxSizing: "border-box",
      }}
    >
      {/* Skeleton Header */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", maxWidth: "680px" }}>
        <div
          style={{
            width: "120px",
            height: "16px",
            borderRadius: "var(--radius-full)",
            background: "var(--surface-2)",
            animation: "pulse 1.8s ease-in-out infinite",
          }}
        />
        <div
          style={{
            width: "360px",
            maxWidth: "90%",
            height: "40px",
            borderRadius: "var(--radius-md)",
            background: "var(--surface-2)",
            animation: "pulse 1.8s ease-in-out infinite",
          }}
        />
        <div
          style={{
            width: "520px",
            maxWidth: "100%",
            height: "20px",
            borderRadius: "var(--radius-sm)",
            background: "var(--surface-2)",
            opacity: 0.7,
            animation: "pulse 1.8s ease-in-out infinite",
          }}
        />
      </div>

      {/* Skeleton Content Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))",
          gap: "var(--space-5)",
          flex: 1,
          marginTop: "var(--space-4)",
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            style={{
              borderRadius: "var(--radius-xl)",
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              padding: "var(--space-6)",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-4)",
              minHeight: "180px",
              animation: `pulse 1.8s ease-in-out infinite ${i * 0.15}s`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ width: "40%", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
              <div style={{ width: "60px", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-full)" }} />
            </div>
            <div style={{ width: "90%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.8 }} />
            <div style={{ width: "70%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.6 }} />
            <div style={{ marginTop: "auto", display: "flex", gap: "var(--space-2)" }}>
              <div style={{ width: "80px", height: "24px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

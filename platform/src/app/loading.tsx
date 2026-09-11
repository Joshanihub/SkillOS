import { CircleNotch } from "@phosphor-icons/react/dist/ssr";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading page content"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "60vh",
        padding: "var(--space-10, 2.5rem)",
        textAlign: "center",
      }}
    >
      <CircleNotch
        size={40}
        weight="bold"
        className="animate-spin"
        style={{
          color: "var(--accent, #E8601F)",
          marginBottom: "var(--space-4, 1rem)",
        }}
        aria-hidden="true"
      />
      <p
        style={{
          fontSize: "var(--text-xs, 0.75rem)",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "var(--text-tertiary, #8D857A)",
        }}
      >
        Loading
      </p>
    </div>
  );
}

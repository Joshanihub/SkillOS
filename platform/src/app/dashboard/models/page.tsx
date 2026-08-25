import Link from "next/link";
import { Wrench } from "@phosphor-icons/react/dist/ssr";

export default function ModelsPage() {
  return (
    <div style={{ maxWidth: 600, margin: "0 auto", padding: "var(--space-16) var(--space-4)", textAlign: "center" }}>
      <div style={{ display: "inline-flex", background: "var(--surface-1)", padding: "var(--space-4)", borderRadius: "var(--radius-full)", marginBottom: "var(--space-6)" }}>
        <Wrench size={32} weight="duotone" color="var(--accent)" />
      </div>
      <h1 style={{ fontSize: "var(--text-3xl)", marginBottom: "var(--space-4)" }}>Model Engine</h1>
      <p style={{ color: "var(--text-secondary)", marginBottom: "var(--space-8)", lineHeight: 1.6 }}>
        Multi-model routing, BYOK (Bring Your Own Key), and cost controls are coming in the next platform release.
      </p>
      <Link href="/dashboard" className="btn btn--secondary">
        ← Back to Dashboard
      </Link>
    </div>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { Question } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Page Not Found — SkillOS Labs Inc",
  description: "The page you are looking for does not exist.",
};

export default function NotFound() {
  return (
    <div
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
      <Question
        size={48}
        weight="duotone"
        style={{ color: "var(--text-tertiary, #999)", marginBottom: "var(--space-4, 1rem)" }}
        aria-hidden="true"
      />
      <p
        style={{
          fontSize: "var(--text-xs, 0.75rem)",
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "var(--accent, #E8601F)",
          marginBottom: "var(--space-3, 0.75rem)",
        }}
      >
        404 · Not found
      </p>
      <h1
        style={{
          fontFamily: "var(--font-display, serif)",
          fontSize: "clamp(2rem, 5vw, 3.5rem)",
          fontWeight: 400,
          lineHeight: 1,
          letterSpacing: "-0.04em",
          color: "var(--text-primary, inherit)",
          marginBottom: "var(--space-6, 1.5rem)",
          maxWidth: "14ch",
        }}
      >
        This page does not exist.
      </h1>
      <p
        style={{
          color: "var(--text-secondary, #666)",
          fontSize: "var(--text-lg, 1.125rem)",
          lineHeight: 1.7,
          maxWidth: "48ch",
          marginBottom: "var(--space-8, 2rem)",
        }}
      >
        The URL you followed may be mistyped, expired, or the resource has been
        removed. Check the address and try again.
      </p>
      <div
        style={{
          display: "flex",
          gap: "var(--space-3, 0.75rem)",
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        <Link id="not-found-home-link" href="/" className="btn btn--primary">
          Return home
        </Link>
        <Link href="/marketplace" className="btn btn--secondary">
          Browse the marketplace
        </Link>
      </div>
    </div>
  );
}

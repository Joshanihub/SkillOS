"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Warning } from "@phosphor-icons/react";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: ErrorProps) {
  useEffect(() => {
    // Log to an error reporting service in production
    console.error("[AppError boundary]", error.message, error.digest);
  }, [error]);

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
      role="alert"
      aria-live="assertive"
    >
      <Warning
        size={48}
        weight="duotone"
        style={{ color: "var(--accent, #E8601F)", marginBottom: "var(--space-4, 1rem)" }}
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
        Something went wrong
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
        An unexpected error occurred.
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
        The page encountered an error it could not recover from automatically.
        {error.digest ? (
          <>
            {" "}
            Reference:{" "}
            <code
              style={{
                fontFamily: "var(--font-mono, monospace)",
                fontSize: "0.85em",
                color: "var(--text-tertiary, #999)",
              }}
            >
              {error.digest}
            </code>
          </>
        ) : null}
      </p>
      <div style={{ display: "flex", gap: "var(--space-3, 0.75rem)", flexWrap: "wrap", justifyContent: "center" }}>
        <button
          id="error-boundary-reset"
          onClick={reset}
          className="btn btn--primary"
          type="button"
        >
          Try again
        </button>
        <Link href="/" className="btn btn--secondary">
          Return home
        </Link>
      </div>
    </div>
  );
}

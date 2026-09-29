"use client";

import { useEffect } from "react";
import Link from "next/link";

// global-error.tsx catches errors thrown by the root layout itself.
// It MUST include its own <html> and <body> tags because it replaces
// the entire root layout when it activates.

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error("[GlobalError boundary]", error.message, error.digest);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          background: "#0d0d0d",
          color: "#f5f5f5",
          margin: 0,
          padding: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            padding: "2.5rem 1.5rem",
            maxWidth: "36rem",
          }}
          role="alert"
          aria-live="assertive"
        >
          <p
            style={{
              fontSize: "0.75rem",
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#E8601F",
              marginBottom: "0.75rem",
            }}
          >
            Critical error
          </p>
          <h1
            style={{
              fontSize: "clamp(2rem, 5vw, 3.25rem)",
              fontWeight: 400,
              lineHeight: 1,
              letterSpacing: "-0.04em",
              marginBottom: "1.5rem",
            }}
          >
            SkillOS Labs Inc could not load.
          </h1>
          <p
            style={{
              color: "rgba(255,255,255,0.6)",
              fontSize: "1.0625rem",
              lineHeight: 1.7,
              marginBottom: "2rem",
            }}
          >
            The application shell encountered an unrecoverable error.
            {error.digest ? (
              <>
                {" "}Reference:{" "}
                <code
                  style={{
                    fontFamily: "monospace",
                    fontSize: "0.85em",
                    color: "rgba(255,255,255,0.4)",
                  }}
                >
                  {error.digest}
                </code>
              </>
            ) : null}
          </p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", justifyContent: "center" }}>
            <button
              id="global-error-reset"
              onClick={reset}
              type="button"
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "0.625rem 1.25rem",
                background: "#E8601F",
                color: "#fff",
                border: "none",
                borderRadius: "0.5rem",
                fontSize: "0.9375rem",
                fontWeight: 600,
                cursor: "pointer",
                letterSpacing: "-0.01em",
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "0.625rem 1.25rem",
                background: "transparent",
                color: "rgba(255,255,255,0.75)",
                border: "1px solid rgba(255,255,255,0.15)",
                borderRadius: "0.5rem",
                fontSize: "0.9375rem",
                fontWeight: 500,
                textDecoration: "none",
                cursor: "pointer",
              }}
            >
              Return home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}

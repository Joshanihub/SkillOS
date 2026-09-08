"use client";

import { useState } from "react";
import { ArrowsClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";

/**
 * Requests one idempotent PID refresh for the signed-in dashboard user.
 * Failure mode: errors remain visible to the user and no successful refresh is implied until the API confirms it.
 */
export function RefreshProjectIntelligenceButton(): React.JSX.Element {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refreshSnapshot(): Promise<void> {
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/project-intelligence/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idempotencyKey: crypto.randomUUID().replaceAll("-", "") }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
          ? payload.error
          : "Project Intelligence could not be refreshed.";
        throw new Error(message);
      }
      router.refresh();
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Project Intelligence could not be refreshed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div>
      <button type="button" className="btn btn--primary" onClick={refreshSnapshot} disabled={isSubmitting}>
        <ArrowsClockwise size={17} aria-hidden="true" /> {isSubmitting ? "Generating…" : "Generate snapshot"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

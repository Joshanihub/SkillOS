"use client";

import { useState, useTransition } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";

interface SkillRowProps {
  skillName: string;
  displayName: string;
  visible: boolean;
  onToggleVisibility: (skillName: string, newValue: boolean) => Promise<void>;
}

export function SkillVisibilityToggle({ 
  skillName, 
  displayName, 
  visible, 
  onToggleVisibility 
}: SkillRowProps) {
  const [isPending, startTransition] = useTransition();
  const [optimisticVisible, setOptimisticVisible] = useState(visible);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async () => {
    const newValue = !optimisticVisible;
    
    // Optimistic update
    setOptimisticVisible(newValue);
    setError(null);

    try {
      await onToggleVisibility(skillName, newValue);
      // Success - optimistic state matches reality
      startTransition(() => {
        // Trigger revalidation
        window.location.reload();
      });
    } catch (err) {
      // Rollback optimistic update on error
      setOptimisticVisible(!newValue);
      setError(err instanceof Error ? err.message : "Failed to toggle visibility");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={isPending}
        className="btn btn--ghost btn--sm"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "var(--space-2)",
          opacity: isPending ? 0.6 : 1,
        }}
        aria-label={`Toggle visibility for ${displayName}`}
      >
        {optimisticVisible ? (
          <>
            <Eye size={16} weight="duotone" />
            Visible
          </>
        ) : (
          <>
            <EyeSlash size={16} weight="duotone" />
            Hidden
          </>
        )}
      </button>
      {error && (
        <span style={{ fontSize: "var(--text-xs)", color: "#ef4444" }}>
          {error}
        </span>
      )}
    </div>
  );
}

export async function toggleSkillVisibility(
  skillName: string,
  visible: boolean
): Promise<void> {
  const res = await fetch("/api/admin/skills/visibility", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skillName, visible }),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error ?? "Failed to update skill visibility");
  }
}

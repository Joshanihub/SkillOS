"use client";

import { useState, useOptimistic } from "react";
import Link from "next/link";
import { Eye, EyeSlash, CheckCircle, Warning } from "@phosphor-icons/react";

interface Skill {
  skillName: string;
  displayName: string;
  tier: number;
  domain: string;
  accessLevel: string;
  status: string;
  featureFlag: boolean;
  activationCount: number;
  overrideAvailable: boolean;
}

interface SkillsTableClientProps {
  skills: Skill[];
}

export function SkillsTableClient({ skills }: SkillsTableClientProps) {
  const [optimisticSkills, setOptimisticSkills] = useOptimistic(skills);
  const [loading, setLoading] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleVisibilityToggle = async (skillName: string, currentValue: boolean) => {
    const newValue = !currentValue;
    setLoading(skillName);
    setError(null);
    setSuccess(null);

    // Optimistic update
    setOptimisticSkills((prev) =>
      prev.map((s) =>
        s.skillName === skillName ? { ...s, featureFlag: newValue } : s
      )
    );

    try {
      const res = await fetch("/api/admin/skills/visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillName, visible: newValue }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to update visibility");
      }

      setSuccess(`${skillName} visibility updated`);
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      // Rollback optimistic update
      setOptimisticSkills((prev) =>
        prev.map((s) =>
          s.skillName === skillName ? { ...s, featureFlag: currentValue } : s
        )
      );
      setError(err instanceof Error ? err.message : "Update failed");
      setTimeout(() => setError(null), 5000);
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      {success && (
        <div
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            background: "rgba(34,197,94,0.12)",
            border: "1px solid rgba(34,197,94,0.3)",
            color: "#22c55e",
            marginBottom: "var(--space-6)",
            fontSize: "var(--text-sm)",
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
          }}
        >
          <CheckCircle size={16} weight="fill" />
          {success}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            background: "rgba(239,68,68,0.12)",
            border: "1px solid rgba(239,68,68,0.3)",
            color: "#ef4444",
            marginBottom: "var(--space-6)",
            fontSize: "var(--text-sm)",
          }}
        >
          <Warning size={16} className="inline mr-1" />
          {error}
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "var(--text-sm)",
          }}
        >
          <thead>
            <tr
              style={{
                background: "var(--surface-1)",
                borderBottom: "1px solid var(--surface-2)",
              }}
            >
              {[
                "Skill",
                "Tier",
                "Domain",
                "Access Level",
                "Status",
                "Activations",
                "Visible",
                "Actions",
              ].map((h) => (
                <th
                  key={h}
                  scope="col"
                  style={{
                    padding: "var(--space-3) var(--space-4)",
                    textAlign: "left",
                    fontWeight: 600,
                    color: "var(--text-secondary)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {optimisticSkills.map((skill) => (
              <tr
                key={skill.skillName}
                style={{ borderBottom: "1px solid var(--surface-2)" }}
                id={`skill-row-${skill.skillName}`}
              >
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <div style={{ fontWeight: 700 }}>{skill.displayName}</div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "var(--text-xs)",
                      color: "var(--text-tertiary)",
                    }}
                  >
                    {skill.skillName}
                  </div>
                </td>
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <span className={`badge badge--tier-${skill.tier}`}>
                    Tier {skill.tier}
                  </span>
                </td>
                <td
                  style={{
                    padding: "var(--space-3) var(--space-4)",
                    color: "var(--text-secondary)",
                    fontSize: "var(--text-xs)",
                  }}
                >
                  {skill.domain}
                </td>
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <form
                    action="/api/admin/skills/access-level"
                    method="post"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-2)",
                      margin: 0,
                    }}
                  >
                    <input type="hidden" name="skillName" value={skill.skillName} />
                    <select
                      name="accessLevel"
                      defaultValue={skill.accessLevel}
                      className="input"
                      style={{
                        width: 150,
                        padding: "4px 8px",
                        fontSize: "var(--text-xs)",
                      }}
                      aria-label={`Access level for ${skill.displayName}`}
                      disabled={!skill.overrideAvailable}
                    >
                      <option value="ordinary">Free (Ordinary)</option>
                      <option value="premium">Pro (Premium)</option>
                      <option value="enterprise_only">Enterprise Only</option>
                    </select>
                    <button
                      type="submit"
                      className="btn btn--secondary btn--sm"
                      disabled={!skill.overrideAvailable}
                    >
                      Save
                    </button>
                  </form>
                </td>
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <form
                    action="/api/admin/skills/status"
                    method="post"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-2)",
                      margin: 0,
                    }}
                  >
                    <input type="hidden" name="skillName" value={skill.skillName} />
                    <select
                      name="status"
                      defaultValue={skill.status}
                      className="input"
                      style={{
                        width: 130,
                        padding: "4px 8px",
                        fontSize: "var(--text-xs)",
                      }}
                      aria-label={`Status for ${skill.displayName}`}
                      disabled={!skill.overrideAvailable}
                    >
                      <option value="experimental">Experimental</option>
                      <option value="stable">Stable</option>
                      <option value="deprecated">Deprecated</option>
                    </select>
                    <button
                      type="submit"
                      className="btn btn--secondary btn--sm"
                      disabled={!skill.overrideAvailable}
                    >
                      Save
                    </button>
                  </form>
                </td>
                <td
                  style={{
                    padding: "var(--space-3) var(--space-4)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "var(--text-xs)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {skill.activationCount.toLocaleString()}
                </td>
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <button
                    type="button"
                    onClick={() =>
                      handleVisibilityToggle(skill.skillName, skill.featureFlag)
                    }
                    disabled={!skill.overrideAvailable || loading === skill.skillName}
                    className="btn btn--ghost btn--sm"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "var(--space-2)",
                      opacity:
                        !skill.overrideAvailable || loading === skill.skillName
                          ? 0.6
                          : 1,
                    }}
                    aria-label={`Toggle visibility for ${skill.displayName}`}
                  >
                    {skill.featureFlag ? (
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
                </td>
                <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                  <div style={{ display: "flex", gap: "var(--space-2)" }}>
                    <Link
                      href={`/skills/${skill.skillName}`}
                      className="btn btn--ghost btn--sm"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View ↗
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

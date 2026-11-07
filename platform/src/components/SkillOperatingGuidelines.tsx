import React from "react";

interface SkillOperatingGuidelinesProps {
  skillContent: string;
}

interface ParsedGuidelines {
  whenToUse: string[] | null;
  whenNotToUse: string[] | null;
  failureModes: string[] | null;
  evidence: string[] | null;
}

function parseBulletsOrLines(text: string | null, maxItems = 6): string[] | null {
  if (!text) return null;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("```") && !l.startsWith("#"));

  const bullets: string[] = [];
  for (const line of lines) {
    // Strip leading bullet markers (- or * or numbered list)
    const cleaned = line.replace(/^(?:[-*]|\d+\.)\s+/, "").trim();
    if (cleaned.length > 0) {
      bullets.push(cleaned);
      if (bullets.length >= maxItems) break;
    }
  }

  return bullets.length > 0 ? bullets : null;
}

function extractGuidelines(content: string): ParsedGuidelines {
  // 1. When to use: check 'When to Use' or 'In Scope'
  const wtuMatch = content.match(
    /(?:###?\s*(?:When to Use|In Scope)[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i
  );
  const whenToUse = parseBulletsOrLines(wtuMatch ? wtuMatch[1] : null, 5);

  // 2. When not to use: check 'When Not to Use' or 'Out of Scope'
  const wntuMatch = content.match(
    /(?:###?\s*(?:When Not to Use|Out of Scope)[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i
  );
  const whenNotToUse = parseBulletsOrLines(wntuMatch ? wntuMatch[1] : null, 5);

  // 3. Known failure modes: check Component 7 or Failure Mode Library
  const fmMatch = content.match(
    /(?:##\s*(?:Component\s+7[^\r\n]*|Failure Modes?[^\r\n]*))\r?\n([\s\S]*?)(?=\r?\n##\s+Component\s+[8-9]|\r?\n##\s+Component\s+1|\r?\n---|$)/i
  );
  let failureModes: string[] | null = null;
  if (fmMatch && fmMatch[1].trim()) {
    // Look specifically for FM items (e.g. FM-01, Mode 1, or bullet points)
    const fmText = fmMatch[1];
    const specificFmMatches = fmText.match(/(?:###?\s*Mode\s+\d+[^\r\n]*|FM-\d+:[^\r\n]*|\*\*(?:Failure Mode|FM-)[^\r\n]*)/gi);
    if (specificFmMatches && specificFmMatches.length > 0) {
      failureModes = specificFmMatches.slice(0, 5).map((m) => m.replace(/^[#*]+\s*/, "").replace(/[*_]+/g, "").trim());
    } else {
      failureModes = parseBulletsOrLines(fmText, 5);
    }
  }

  // 4. Evidence: check explicit Evidence section or Component 13 (Validation Record)
  const evMatch =
    content.match(/(?:###?\s*Evidence[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i) ||
    content.match(/(?:##\s*(?:Component\s+13[^\r\n]*|Validation Record[^\r\n]*))\r?\n([\s\S]*?)(?=\r?\n##\s+Component|\r?\n---|$)/i);
  let evidence: string[] | null = null;
  if (evMatch && evMatch[1].trim()) {
    const evText = evMatch[1];
    const scenarios = evText.match(/(?:###?\s*Scenario\s+\d+[^\r\n]*|\*\*Scenario\s+\d+[^\r\n]*|test_\d+_[a-z0-9_-]+[^\r\n]*)/gi);
    if (scenarios && scenarios.length > 0) {
      evidence = scenarios.slice(0, 5).map((s) => s.replace(/^[#*]+\s*/, "").replace(/[*_]+/g, "").trim());
    } else {
      evidence = parseBulletsOrLines(evText, 4);
    }
  }

  return { whenToUse, whenNotToUse, failureModes, evidence };
}

export function SkillOperatingGuidelines({ skillContent }: SkillOperatingGuidelinesProps) {
  const guidelines = extractGuidelines(skillContent);

  const sections = [
    {
      id: "when-to-use",
      title: "When to use",
      items: guidelines.whenToUse,
      borderColor: "var(--border-subtle)",
      badgeBg: "rgba(22, 101, 52, 0.12)",
      badgeColor: "#166534",
    },
    {
      id: "when-not-to-use",
      title: "When not to use",
      items: guidelines.whenNotToUse,
      borderColor: "var(--border-subtle)",
      badgeBg: "rgba(154, 52, 18, 0.12)",
      badgeColor: "#9a3412",
    },
    {
      id: "known-failure-modes",
      title: "Known failure modes",
      items: guidelines.failureModes,
      borderColor: "var(--border-subtle)",
      badgeBg: "rgba(133, 77, 14, 0.12)",
      badgeColor: "#854d0e",
    },
    {
      id: "evidence",
      title: "Evidence & Validation",
      items: guidelines.evidence,
      borderColor: "var(--border-subtle)",
      badgeBg: "rgba(232, 96, 31, 0.12)",
      badgeColor: "var(--accent)",
    },
  ];

  return (
    <section
      aria-label="Skill Operating Guidelines"
      style={{
        marginBottom: "2.5rem",
        padding: "1.5rem",
        borderRadius: "12px",
        border: "1px solid var(--border-default)",
        backgroundColor: "var(--surface-0)",
      }}
    >
      <div style={{ marginBottom: "1.25rem" }}>
        <h2
          style={{
            fontSize: "1.125rem",
            fontWeight: 600,
            color: "var(--text-primary)",
            margin: "0 0 0.25rem 0",
            letterSpacing: "-0.01em",
          }}
        >
          Operating Boundaries &amp; Reliability
        </h2>
        <p
          style={{
            fontSize: "0.85rem",
            color: "var(--text-tertiary)",
            margin: 0,
          }}
        >
          Structured operational parameters extracted from the SDS specification.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "1rem",
        }}
      >
        {sections.map((section) => (
          <div
            key={section.id}
            style={{
              padding: "1rem 1.15rem",
              borderRadius: "8px",
              border: `1px solid ${section.borderColor}`,
              backgroundColor: "var(--bg-surface)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "0.75rem",
              }}
            >
              <h3
                style={{
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  margin: 0,
                }}
              >
                {section.title}
              </h3>
            </div>

            {section.items && section.items.length > 0 ? (
              <ul
                style={{
                  margin: 0,
                  paddingLeft: "1.2rem",
                  fontSize: "0.825rem",
                  color: "var(--text-secondary)",
                  lineHeight: 1.5,
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                }}
              >
                {section.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            ) : (
              <div
                style={{
                  fontSize: "0.825rem",
                  color: "var(--text-tertiary)",
                  fontStyle: "italic",
                  padding: "0.25rem 0",
                }}
              >
                Not specified
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

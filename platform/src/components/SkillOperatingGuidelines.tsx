import React from "react";
import YAML from "yaml";

interface SkillOperatingGuidelinesProps {
  skillContent: string;
}

interface ValidationTest {
  name: string;
  result: string;
}

interface ValidationRecord {
  validationDate: string | null;
  model: string | null;
  validatedBy: string | null;
  overallResult: string | null;
  tests: ValidationTest[];
}

interface ParsedGuidelines {
  whenToUse: string[] | null;
  whenNotToUse: string[] | null;
  failureModes: {
    items: string[];
    remainingCount: number;
  } | null;
  validation: ValidationRecord | null;
}

function renderInlineMarkdown(text: string): React.ReactNode {
  // Split on bold (**...**) and inline code (`...`)
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={i} style={{ color: "var(--text-primary)", fontWeight: 600 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={i}
          style={{
            backgroundColor: "var(--surface-2)",
            padding: "0.12rem 0.35rem",
            borderRadius: "4px",
            fontFamily: "var(--font-mono)",
            fontSize: "0.775rem",
            color: "var(--text-primary)",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function parseBulletsOrLines(text: string | null, maxItems = 5): string[] | null {
  if (!text) return null;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("```") && !l.startsWith("#"));

  const bullets: string[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^(?:[-*]|\d+\.)\s+/, "").trim();
    if (cleaned.length > 0) {
      bullets.push(cleaned);
      if (bullets.length >= maxItems) break;
    }
  }

  return bullets.length > 0 ? bullets : null;
}

function parseComponent7(rawText: string | null): { items: string[]; remainingCount: number } | null {
  if (!rawText) return null;
  const items: string[] = [];

  // Pattern A: Table format (| 1 | Failure Mode | ...)
  const tableRows = rawText.match(/^\|\s*\d+\s*\|\s*([^|]+)\s*\|/gm);
  if (tableRows && tableRows.length > 0) {
    for (const row of tableRows) {
      const m = row.match(/^\|\s*\d+\s*\|\s*([^|]+)\s*\|/);
      if (m && m[1].trim() && !m[1].toLowerCase().includes("failure mode")) {
        items.push(m[1].trim());
      }
    }
  }

  // Pattern B: FAILURE MODE \d+: ... (e.g. software-architect)
  if (items.length === 0) {
    const fmKeywordMatches = rawText.match(/FAILURE MODE \d+:[^\r\n]+/gi);
    if (fmKeywordMatches && fmKeywordMatches.length > 0) {
      for (const m of fmKeywordMatches) {
        items.push(m.trim());
      }
    }
  }

  // Pattern C: ### FM-\d+ or ### Mode \d+ or ### Failure Mode headers
  if (items.length === 0) {
    const headerMatches = rawText.match(/^###?\s*(?:FM-\d+|Mode\s+\d+|F-\d+|Failure Mode)[^\r\n]+/gim);
    if (headerMatches && headerMatches.length > 0) {
      for (const h of headerMatches) {
        items.push(h.replace(/^###?\s*/, "").trim());
      }
    }
  }

  // Pattern D: Numbered list items: 1. **...** — ... (e.g. hallucination-guard)
  if (items.length === 0) {
    const numberedMatches = rawText.match(/^\d+\.\s+[^\r\n]+/gm);
    if (numberedMatches && numberedMatches.length > 0) {
      for (const n of numberedMatches) {
        items.push(n.replace(/^\d+\.\s+/, "").trim());
      }
    }
  }

  // Pattern E: Bullet points
  if (items.length === 0) {
    const bullets = rawText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("- ") || l.startsWith("* "));
    for (const b of bullets) {
      items.push(b.replace(/^[-*]\s+/, "").trim());
    }
  }

  if (items.length === 0) return null;

  const total = items.length;
  const top3 = items.slice(0, 3);
  const remainingCount = total > 3 ? total - 3 : 0;
  return { items: top3, remainingCount };
}

function parseComponent13(rawText: string | null): ValidationRecord | null {
  if (!rawText) return null;

  // Extract YAML block from code fence or raw body
  const fenceMatch = rawText.match(/```(?:yaml)?\r?\n([\s\S]*?)\r?\n```/i);
  const text = fenceMatch ? fenceMatch[1] : rawText;

  let data: Record<string, any> | null = null;
  try {
    data = YAML.parse(text);
  } catch {
    // If YAML contains non-standard tokens (like unquoted ? in software-architect), fall back gracefully
  }

  const root =
    data && typeof data === "object" && data.validation && typeof data.validation === "object"
      ? { ...data, ...data.validation }
      : data || {};

  const validationDate =
    root.validation_date ||
    root.date ||
    text.match(/validation_date:\s*([^\r\n]+)/i)?.[1]?.trim() ||
    null;

  const rawModel =
    root.model_tested_on ||
    root.model ||
    root.model_tested ||
    root.model_used ||
    text.match(/model(?:_tested_on|_tested|_used)?:\s*(.+)$/im)?.[1]?.trim().replace(/^["'](.*)["']$/, '$1') ||
    null;

  // Render model verbatim without shortening or stripping qualifiers
  const model = rawModel;

  const validatedBy =
    root.validated_by ||
    text.match(/validated_by:\s*(.+)$/im)?.[1]?.trim().replace(/^["'](.*)["']$/, '$1') ||
    null;

  // Surface overall_result verbatim without shortening or stripping qualifiers
  const overallResult =
    root.overall_result ||
    text.match(/overall_result:\s*(.+)$/im)?.[1]?.trim().replace(/^["'](.*)["']$/, '$1') ||
    null;

  const tests: ValidationTest[] = [];

  if (data && typeof data === "object") {
    for (const [k, v] of Object.entries(root)) {
      if (/^test[_\d]/i.test(k) && typeof v === "object" && v !== null) {
        const testName = k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        // prefer explicit result; fall back to expected_result; ignore expected_elements (array, not a result)
        const rawResult = (v as any).result || (v as any).expected_result || null;
        if (!rawResult) continue; // skip entries that only have expected_elements / notes
        const testResult = String(rawResult).replace(/["?]/g, "").trim();
        // Surface expected_elements count if present
        const expectedElements = Array.isArray((v as any).expected_elements)
          ? ` (${(v as any).expected_elements.length} criteria)`
          : "";
        tests.push({ name: testName + expectedElements, result: testResult });
      }
    }
    if (root.test_scenarios && Array.isArray(root.test_scenarios)) {
      for (const t of root.test_scenarios) {
        if (t && typeof t === "object") {
          tests.push({
            name: String(t.name || "Scenario"),
            result: String(t.result || "PASS").replace(/["?]/g, "").trim(),
          });
        }
      }
    }
  }

  // Fallback regex if YAML parsing failed to extract tests
  if (tests.length === 0) {
    const testBlocks = text.match(/(test_\d+[a-z0-9_]*):[\s\S]*?result:\s*([^\r\n]+)/gi);
    if (testBlocks) {
      for (const b of testBlocks) {
        const m = b.match(/(test_\d+[a-z0-9_]*):[\s\S]*?result:\s*([^\r\n]+)/i);
        if (m) {
          const testName = m[1].replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          const testResult = m[2].replace(/["?]/g, "").trim();
          tests.push({ name: testName, result: testResult });
        }
      }
    }
  }

  if (!validationDate && !model && !validatedBy && tests.length === 0) {
    return null;
  }

  return { validationDate, model, validatedBy, overallResult, tests: tests.slice(0, 4) };
}

function extractGuidelines(content: string): ParsedGuidelines {
  // 1. When to use
  const wtuMatch = content.match(
    /(?:###?\s*(?:When to Use|In Scope)[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i
  );
  const whenToUse = parseBulletsOrLines(wtuMatch ? wtuMatch[1] : null, 5);

  // 2. When not to use
  const wntuMatch = content.match(
    /(?:###?\s*(?:When Not to Use|Out of Scope)[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i
  );
  const whenNotToUse = parseBulletsOrLines(wntuMatch ? wntuMatch[1] : null, 5);

  // 3. Known failure modes (Component 7)
  const fmMatch = content.match(
    /(?:##\s*(?:Component\s+7[^\r\n]*|Failure Modes?[^\r\n]*))\r?\n([\s\S]*?)(?=\r?\n##\s+Component\s+[8-9]|\r?\n##\s+Component\s+1|\r?\n---|$)/i
  );
  const failureModes = parseComponent7(fmMatch ? fmMatch[1] : null);

  // 4. Component 13: Validation Record
  const evMatch =
    content.match(/(?:##\s*(?:Component\s+13[^\r\n]*|Validation Record[^\r\n]*))\r?\n([\s\S]*?)(?=\r?\n##\s+Component|\r?\n---|$)/i) ||
    content.match(/(?:###?\s*Evidence[^\r\n]*)\r?\n([\s\S]*?)(?=\r?\n###?|\r?\n---|\r?\n##\s+Component|$)/i);
  const validation = parseComponent13(evMatch ? evMatch[1] : null);

  return { whenToUse, whenNotToUse, failureModes, validation };
}

export function SkillOperatingGuidelines({ skillContent }: SkillOperatingGuidelinesProps) {
  const guidelines = extractGuidelines(skillContent);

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
        {/* Card 1: When to use */}
        <div
          style={{
            padding: "1rem 1.15rem",
            borderRadius: "8px",
            border: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
              When to use
            </h3>
          </div>
          {guidelines.whenToUse && guidelines.whenToUse.length > 0 ? (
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
              {guidelines.whenToUse.map((item, idx) => (
                <li key={idx}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          ) : (
            <div style={{ fontSize: "0.825rem", color: "var(--text-tertiary)", fontStyle: "italic", padding: "0.25rem 0" }}>
              Not specified
            </div>
          )}
        </div>

        {/* Card 2: When not to use */}
        <div
          style={{
            padding: "1rem 1.15rem",
            borderRadius: "8px",
            border: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
              When not to use
            </h3>
          </div>
          {guidelines.whenNotToUse && guidelines.whenNotToUse.length > 0 ? (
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
              {guidelines.whenNotToUse.map((item, idx) => (
                <li key={idx}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          ) : (
            <div style={{ fontSize: "0.825rem", color: "var(--text-tertiary)", fontStyle: "italic", padding: "0.25rem 0" }}>
              Not specified
            </div>
          )}
        </div>

        {/* Card 3: Known failure modes */}
        <div
          style={{
            padding: "1rem 1.15rem",
            borderRadius: "8px",
            border: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
              Known failure modes
            </h3>
          </div>
          {guidelines.failureModes && guidelines.failureModes.items.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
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
                {guidelines.failureModes.items.map((item, idx) => (
                  <li key={idx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ul>
              {guidelines.failureModes.remainingCount > 0 && (
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", paddingLeft: "1.2rem", fontStyle: "italic" }}>
                  + {guidelines.failureModes.remainingCount} more failure modes documented in specification below
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: "0.825rem", color: "var(--text-tertiary)", fontStyle: "italic", padding: "0.25rem 0" }}>
              Not specified
            </div>
          )}
        </div>

        {/* Card 4: Self-reported validation record */}
        <div
          style={{
            padding: "1rem 1.15rem",
            borderRadius: "8px",
            border: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ marginBottom: "0.6rem" }}>
            <h3 style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--text-primary)", margin: "0 0 0.15rem 0" }}>
              Self-reported validation record
            </h3>
            <p style={{ fontSize: "0.725rem", color: "var(--text-tertiary)", margin: 0, fontStyle: "italic" }}>
              Declared by the skill author; not independently verified.
            </p>
          </div>

          {guidelines.validation ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              {guidelines.validation.overallResult && (
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  <span style={{ color: "var(--text-tertiary)" }}>Overall:</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>
                    {guidelines.validation.overallResult}
                  </span>
                </div>
              )}
              {guidelines.validation.validationDate && (
                <div style={{ display: "flex", gap: "0.4rem" }}>
                  <span style={{ color: "var(--text-tertiary)" }}>Date:</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>{guidelines.validation.validationDate}</span>
                </div>
              )}
              {guidelines.validation.model && (
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  <span style={{ color: "var(--text-tertiary)" }}>Model:</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", wordBreak: "break-word" }}>
                    {guidelines.validation.model}
                  </span>
                </div>
              )}
              {guidelines.validation.validatedBy && (
                <div style={{ display: "flex", gap: "0.4rem" }}>
                  <span style={{ color: "var(--text-tertiary)" }}>Validated by:</span>
                  <span>{guidelines.validation.validatedBy}</span>
                </div>
              )}
              {guidelines.validation.tests.length > 0 && (
                <div style={{ paddingTop: "0.25rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                  <span style={{ color: "var(--text-tertiary)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Test Scenarios:
                  </span>
                  <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                    {guidelines.validation.tests.map((t, idx) => {
                      // Neutral label — the validation is self-reported, not independently verified.
                      // Colour-coding pass/fail would imply verification we do not have.
                      // All results are shown in --text-secondary (meets 4.5:1 on both light and dark bg-surface).
                      const resultLabel = t.result
                        ? `${t.result} (declared)`
                        : "declared";
                      return (
                        <li key={idx} style={{ fontSize: "0.775rem", wordBreak: "break-word" }}>
                          <span style={{ color: "var(--text-tertiary)" }}>{t.name}:</span>{" "}
                          <span style={{ color: "var(--text-secondary)", fontFamily: "var(--font-mono)", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            {resultLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: "0.825rem", color: "var(--text-tertiary)", fontStyle: "italic", padding: "0.25rem 0" }}>
              Not specified
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

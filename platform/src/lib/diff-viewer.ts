/**
 * SkillOS Labs Inc Platform — SDS Diff Engine (BUILD-FF)
 *
 * Computes deterministic line-level diffs and component-level impact assessments
 * between canonical registry skills and proposed contributor submissions.
 */

export interface DiffLine {
  type: "added" | "removed" | "unchanged";
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface ComponentChange {
  componentName: string;
  status: "added" | "removed" | "modified" | "unchanged";
  summary: string;
}

export interface SdsDiffResult {
  addedLinesCount: number;
  removedLinesCount: number;
  unchangedLinesCount: number;
  changedComponents: string[];
  componentChanges: Record<string, ComponentChange>;
  diffLines: DiffLine[];
}

/**
 * Extracts SDS components (e.g. "Component 2 — Professional Identity") and their text blocks.
 */
export function extractSdsComponents(markdown: string): Map<string, string> {
  const componentMap = new Map<string, string>();
  if (!markdown) return componentMap;

  const headerRegex = /##\s+(Component\s+\d+\s+—\s+[^\r\n]+)/g;
  const matches: Array<{ name: string; index: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(markdown)) !== null) {
    matches.push({ name: match[1].trim(), index: match.index });
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const startIndex = current.index;
    const endIndex = i + 1 < matches.length ? matches[i + 1].index : markdown.length;
    const content = markdown.substring(startIndex, endIndex).trim();
    componentMap.set(current.name, content);
  }

  return componentMap;
}

/**
 * Computes an LCS-based line-by-line diff between two strings.
 */
export function computeLineDiff(before: string, after: string): DiffLine[] {
  const oldLines = before ? before.split(/\r?\n/) : [];
  const newLines = after ? after.split(/\r?\n/) : [];

  const n = oldLines.length;
  const m = newLines.length;

  // LCS Matrix
  // For safety on very large files, limit DP matrix to 2000 lines
  if (n > 2000 || m > 2000) {
    return [
      ...oldLines.map((l, i) => ({ type: "removed" as const, content: l, oldLineNumber: i + 1 })),
      ...newLines.map((l, i) => ({ type: "added" as const, content: l, newLineNumber: i + 1 })),
    ];
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (oldLines[i - 1] === newLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to build diff
  const result: DiffLine[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      result.push({
        type: "unchanged",
        content: oldLines[i - 1],
        oldLineNumber: i,
        newLineNumber: j,
      });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.push({
        type: "added",
        content: newLines[j - 1],
        newLineNumber: j,
      });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      result.push({
        type: "removed",
        content: oldLines[i - 1],
        oldLineNumber: i,
      });
      i--;
    }
  }

  return result.reverse();
}

/**
 * Generates an end-to-end SDS comparison between canonical and proposed skill artifacts.
 */
export function generateSdsDiff(beforeContent: string, afterContent: string): SdsDiffResult {
  const diffLines = computeLineDiff(beforeContent, afterContent);

  let addedLinesCount = 0;
  let removedLinesCount = 0;
  let unchangedLinesCount = 0;

  for (const line of diffLines) {
    if (line.type === "added") addedLinesCount++;
    else if (line.type === "removed") removedLinesCount++;
    else unchangedLinesCount++;
  }

  const beforeComponents = extractSdsComponents(beforeContent);
  const afterComponents = extractSdsComponents(afterContent);

  const allComponentNames = Array.from(
    new Set([...Array.from(beforeComponents.keys()), ...Array.from(afterComponents.keys())])
  );

  const changedComponents: string[] = [];
  const componentChanges: Record<string, ComponentChange> = {};

  for (const name of allComponentNames) {
    const beforeText = beforeComponents.get(name);
    const afterText = afterComponents.get(name);

    if (beforeText && !afterText) {
      changedComponents.push(name);
      componentChanges[name] = {
        componentName: name,
        status: "removed",
        summary: "Component was deleted in proposed submission.",
      };
    } else if (!beforeText && afterText) {
      changedComponents.push(name);
      componentChanges[name] = {
        componentName: name,
        status: "added",
        summary: "New component introduced in proposed submission.",
      };
    } else if (beforeText !== afterText) {
      changedComponents.push(name);
      componentChanges[name] = {
        componentName: name,
        status: "modified",
        summary: "Component specification content was revised.",
      };
    } else {
      componentChanges[name] = {
        componentName: name,
        status: "unchanged",
        summary: "Component identical to canonical standard.",
      };
    }
  }

  return {
    addedLinesCount,
    removedLinesCount,
    unchangedLinesCount,
    changedComponents,
    componentChanges,
    diffLines,
  };
}

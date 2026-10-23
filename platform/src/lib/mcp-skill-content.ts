export function truncateSkillInfoSection(text: string, maxLength: number): string {
  const normalized = text.trim().replace(/^:\s*/, "");
  if (normalized.length <= maxLength) return normalized;

  const sentenceBoundary = normalized.slice(0, maxLength + 1).search(/[.!?](?=\s|$)[\s\S]*$/);
  if (sentenceBoundary >= Math.floor(maxLength * 0.5)) {
    return `${normalized.slice(0, sentenceBoundary + 1).trim()} [truncated]`;
  }

  const wordBoundary = normalized.slice(0, maxLength + 1).lastIndexOf(" ");
  return `${normalized.slice(0, Math.max(1, wordBoundary)).trim()} [truncated]`;
}

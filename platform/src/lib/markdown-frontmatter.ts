import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

const FRONTMATTER_PATTERN = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export interface ParsedMarkdownFrontmatter {
  data: Record<string, unknown>;
  content: string;
  frontmatterText: string;
}

/** Parse a leading YAML mapping with duplicate-key and alias expansion disabled. */
export function parseMarkdownFrontmatter(markdown: string): ParsedMarkdownFrontmatter {
  const source = markdown.replace(/^\uFEFF/, "");
  const match = source.match(FRONTMATTER_PATTERN);
  if (!match) return { data: {}, content: source, frontmatterText: "" };

  const parsed: unknown = parseYaml(match[1], {
    uniqueKeys: true,
    stringKeys: true,
    maxAliasCount: 0,
  });
  if (parsed === null || parsed === undefined) {
    return { data: {}, content: source.slice(match[0].length), frontmatterText: match[1] };
  }
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Markdown YAML frontmatter must contain a mapping.");
  }

  return {
    data: parsed as Record<string, unknown>,
    content: source.slice(match[0].length),
    frontmatterText: match[1],
  };
}

/** Write YAML frontmatter while preserving the markdown body bytes. */
export function stringifyMarkdownFrontmatter(
  markdownBody: string,
  metadata: Record<string, unknown>,
): string {
  const serializedMetadata = stringifyYaml(metadata, { lineWidth: 0 }).trimEnd();
  if (!serializedMetadata) throw new TypeError("Markdown frontmatter metadata must not be empty.");
  return `---\n${serializedMetadata}\n---\n${markdownBody}`;
}

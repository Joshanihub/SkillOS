export interface GitHubWorkflowEventInput {
  eventType: "issues" | "pull_request";
  action: "opened";
  repository: string;
  number: number;
  title: string;
  body: string;
  url: string;
  sender: string | null;
  labels: string[];
}

export interface ParsedGitHubWorkflowEvent {
  eventType: GitHubWorkflowEventInput["eventType"];
  repository: string;
  input: GitHubWorkflowEventInput;
}

export function normalizeGitHubRepositoryFullName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  const parts = normalized.split("/");
  if (parts.length !== 2) return null;
  const [owner, repository] = parts;
  if (!owner || !repository || owner.length > 39 || repository.length > 100) return null;
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(owner)) return null;
  if (!/^[a-z0-9_.-]+$/.test(repository) || repository === "." || repository === "..") return null;
  return `${owner}/${repository}`;
}

export function parseGitHubWorkflowEvent(eventType: string, payload: unknown): ParsedGitHubWorkflowEvent | null {
  if (eventType !== "issues" && eventType !== "pull_request") return null;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;

  const event = payload as Record<string, unknown>;
  if (event.action !== "opened") return null;
  const repositoryObject = event.repository;
  if (!repositoryObject || typeof repositoryObject !== "object" || Array.isArray(repositoryObject)) return null;
  const repository = normalizeGitHubRepositoryFullName((repositoryObject as Record<string, unknown>).full_name);
  if (!repository) return null;

  const item = eventType === "issues" ? event.issue : event.pull_request;
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const record = item as Record<string, unknown>;
  if (!Number.isSafeInteger(record.number) || Number(record.number) < 1) return null;
  const title = typeof record.title === "string" ? record.title.slice(0, 500) : "";
  const body = typeof record.body === "string" ? record.body.slice(0, 20_000) : "";
  const url = typeof record.html_url === "string" && record.html_url.length <= 2_000 ? record.html_url : "";
  const senderObject = event.sender;
  const sender = senderObject && typeof senderObject === "object" && !Array.isArray(senderObject)
    ? typeof (senderObject as Record<string, unknown>).login === "string"
      ? String((senderObject as Record<string, unknown>).login).slice(0, 100)
      : null
    : null;
  const rawLabels = Array.isArray(record.labels) ? record.labels : [];
  const labels = rawLabels.flatMap((label) => {
    if (!label || typeof label !== "object" || Array.isArray(label)) return [];
    const name = (label as Record<string, unknown>).name;
    return typeof name === "string" ? [name.slice(0, 100)] : [];
  }).slice(0, 50);

  return {
    eventType,
    repository,
    input: {
      eventType,
      action: "opened",
      repository,
      number: Number(record.number),
      title,
      body,
      url,
      sender,
      labels,
    },
  };
}

export interface UserGuideFeedbackSubmission {
  feedbackKey: string;
  rating: "helpful" | "unhelpful";
  reasonCategory?: "not_answered" | "confusing" | "not_useful" | "broken" | "needed_human" | "other";
  userComment?: string;
  messageQuery?: string;
  currentPath?: string;
}

export class UserGuideFeedbackRequestError extends Error {
  constructor(readonly status: number | null) {
    super("The feedback service did not confirm that the response was saved.");
    this.name = "UserGuideFeedbackRequestError";
  }
}

/** Only resolves after the API confirms a durable feedback record was written. */
export async function submitUserGuideFeedback(
  submission: UserGuideFeedbackSubmission,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetcher("/api/user-guide/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission),
    });
  } catch {
    throw new UserGuideFeedbackRequestError(null);
  }

  if (!response.ok) throw new UserGuideFeedbackRequestError(response.status);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new UserGuideFeedbackRequestError(response.status);
  }

  if (
    typeof payload !== "object" || payload === null ||
    !("ok" in payload) || payload.ok !== true ||
    !("id" in payload) || typeof payload.id !== "string" || payload.id.length === 0
  ) {
    throw new UserGuideFeedbackRequestError(response.status);
  }

  return payload.id;
}

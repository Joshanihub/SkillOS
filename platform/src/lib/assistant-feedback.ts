export interface AssistantFeedbackPayload {
  rating: "helpful" | "unhelpful";
  reasonCategory?:
    | "not_answered"
    | "confusing"
    | "not_useful"
    | "broken"
    | "needed_human"
    | "other";
  userComment?: string;
  messageQuery?: string;
  currentPath?: string;
  timestamp?: string;
}

export interface StoredFeedbackItem extends AssistantFeedbackPayload {
  id: string;
  timestamp: string;
}

// In-memory feedback store with cap to prevent unbounded growth in serverless runtime
const MAX_FEEDBACK_BUFFER = 200;
const feedbackBuffer: StoredFeedbackItem[] = [];

export async function recordAssistantFeedback(
  payload: AssistantFeedbackPayload
): Promise<{ success: boolean; id: string }> {
  const id = `fbk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const item: StoredFeedbackItem = {
    id,
    rating: payload.rating,
    reasonCategory: payload.reasonCategory,
    userComment: payload.userComment ? payload.userComment.trim().slice(0, 1000) : undefined,
    messageQuery: payload.messageQuery ? payload.messageQuery.trim().slice(0, 500) : undefined,
    currentPath: payload.currentPath ? payload.currentPath.slice(0, 200) : undefined,
    timestamp: payload.timestamp || new Date().toISOString(),
  };

  // Prepend new item
  feedbackBuffer.unshift(item);
  if (feedbackBuffer.length > MAX_FEEDBACK_BUFFER) {
    feedbackBuffer.pop();
  }

  // Structured operator logging (non-sensitive)
  console.info("[SkillOS Assistant Feedback]", {
    id: item.id,
    rating: item.rating,
    reason: item.reasonCategory,
    path: item.currentPath,
    hasComment: Boolean(item.userComment),
  });

  return { success: true, id };
}

export function getRecentAssistantFeedback(limit: number = 20): StoredFeedbackItem[] {
  return feedbackBuffer.slice(0, limit);
}

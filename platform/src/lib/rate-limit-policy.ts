export interface RateLimitDecision {
  success: boolean;
}

/** Return true only when the caller has exhausted the request budget. */
export function shouldRejectRateLimitedRequest(result: RateLimitDecision): boolean {
  return !result.success;
}

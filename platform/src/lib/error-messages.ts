/**
 * SkillOS Labs Inc — User-Friendly Error Messages
 *
 * Maps error codes to plain-language messages that are safe to show users.
 * Never includes stack traces, SQL errors, hostnames, connection strings, or
 * internal implementation details.
 *
 * Design principle: Error messages should be:
 * 1. Actionable — tell the user what they can do
 * 2. Honest — don't promise specific timelines we can't guarantee
 * 3. Compassionate — acknowledge frustration without being overly casual
 * 4. Secure — never expose internal system details
 */

import type { ErrorCode } from "./api-response";

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  DB_UNREACHABLE:
    "SkillOS is temporarily unable to load your data. We're working on it. Please try again in a little while.",

  DB_QUOTA_EXCEEDED:
    "SkillOS is temporarily unable to load your data. We're working on it. Please try again in a little while.",

  SERVICE_UNAVAILABLE:
    "SkillOS is temporarily unable to load your data. We're working on it. Please try again in a little while.",

  CIRCUIT_BREAKER_OPEN:
    "SkillOS is temporarily unable to load your data. We're working on it. Please try again in a little while.",

  DB_TIMEOUT:
    "The request took too long. Please try again.",

  RATE_LIMITED:
    "You're doing that a bit fast. Please wait a moment.",

  UNAUTHORIZED:
    "You need to be signed in to do that.",

  FORBIDDEN:
    "You don't have permission to do that.",

  NOT_FOUND:
    "That resource could not be found.",

  VALIDATION_ERROR:
    "The request contained invalid data.",

  INTERNAL_ERROR:
    "Something went wrong. Please try again.",
};

/**
 * Get user-friendly message for an error code
 */
export function getUserFriendlyMessage(code: ErrorCode): string {
  return ERROR_MESSAGES[code] || ERROR_MESSAGES.INTERNAL_ERROR;
}

/**
 * Get a brief title for an error code (for UI banners/toasts)
 */
export function getErrorTitle(code: ErrorCode): string {
  switch (code) {
    case "DB_UNREACHABLE":
    case "DB_QUOTA_EXCEEDED":
    case "SERVICE_UNAVAILABLE":
    case "CIRCUIT_BREAKER_OPEN":
      return "Service Temporarily Unavailable";

    case "DB_TIMEOUT":
      return "Request Timed Out";

    case "RATE_LIMITED":
      return "Slow Down";

    case "UNAUTHORIZED":
      return "Sign In Required";

    case "FORBIDDEN":
      return "Permission Denied";

    case "NOT_FOUND":
      return "Not Found";

    case "VALIDATION_ERROR":
      return "Invalid Input";

    case "INTERNAL_ERROR":
    default:
      return "Error";
  }
}

/**
 * Check if an error code indicates a service/infrastructure issue
 * (vs user error like validation or auth)
 */
export function isServiceError(code: ErrorCode): boolean {
  return [
    "DB_UNREACHABLE",
    "DB_QUOTA_EXCEEDED",
    "DB_TIMEOUT",
    "SERVICE_UNAVAILABLE",
    "CIRCUIT_BREAKER_OPEN",
    "INTERNAL_ERROR",
  ].includes(code);
}

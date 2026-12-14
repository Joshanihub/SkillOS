/**
 * SkillOS Labs Inc — Standard API Response Envelope
 *
 * Provides consistent error and success response formats across all API routes.
 * Never exposes stack traces, connection strings, or internal details to clients.
 *
 * Error Envelope:
 * {
 *   error: {
 *     code: string,
 *     message: string,          // User-safe, plain language
 *     retryable: boolean,
 *     retryAfterSeconds?: number,
 *     requestId: string          // For log correlation
 *   }
 * }
 *
 * HTTP Status Mapping:
 * - 503: DB_UNREACHABLE, DB_QUOTA_EXCEEDED, SERVICE_UNAVAILABLE (with Retry-After)
 * - 429: RATE_LIMITED (with Retry-After)
 * - 401: UNAUTHORIZED
 * - 404: NOT_FOUND
 * - 400: VALIDATION_ERROR
 * - 500: INTERNAL_ERROR, UNKNOWN
 */

import { NextResponse } from "next/server";
import { CircuitBreakerOpenError, DbErrorCode } from "./db-circuit-breaker";
import { Prisma } from "@prisma/client";

export type ErrorCode =
  | "DB_UNREACHABLE"
  | "DB_QUOTA_EXCEEDED"
  | "DB_TIMEOUT"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "CIRCUIT_BREAKER_OPEN";

export interface ApiError {
  code: ErrorCode;
  message: string; // User-safe, no internals
  retryable: boolean;
  retryAfterSeconds?: number;
  requestId: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiError;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/**
 * Generate a short request ID for log correlation
 */
export function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Map error codes to HTTP status codes
 */
function getHttpStatus(code: ErrorCode): number {
  switch (code) {
    case "DB_UNREACHABLE":
    case "DB_QUOTA_EXCEEDED":
    case "SERVICE_UNAVAILABLE":
    case "CIRCUIT_BREAKER_OPEN":
      return 503;

    case "DB_TIMEOUT":
      return 504;

    case "RATE_LIMITED":
      return 429;

    case "UNAUTHORIZED":
      return 401;

    case "FORBIDDEN":
      return 403;

    case "NOT_FOUND":
      return 404;

    case "VALIDATION_ERROR":
      return 400;

    case "INTERNAL_ERROR":
    default:
      return 500;
  }
}

/**
 * Get user-friendly message for error code
 */
function getUserMessage(code: ErrorCode): string {
  switch (code) {
    case "DB_UNREACHABLE":
    case "DB_QUOTA_EXCEEDED":
    case "SERVICE_UNAVAILABLE":
    case "CIRCUIT_BREAKER_OPEN":
      return "SkillOS is temporarily unable to load your data. We're working on it. Please try again in a little while.";

    case "DB_TIMEOUT":
      return "The request took too long. Please try again.";

    case "RATE_LIMITED":
      return "You're doing that a bit fast. Please wait a moment.";

    case "UNAUTHORIZED":
      return "You need to be signed in to do that.";

    case "FORBIDDEN":
      return "You don't have permission to do that.";

    case "NOT_FOUND":
      return "That resource could not be found.";

    case "VALIDATION_ERROR":
      return "The request contained invalid data.";

    case "INTERNAL_ERROR":
    default:
      return "Something went wrong. Please try again.";
  }
}

/**
 * Determine if an error is retryable
 */
function isRetryable(code: ErrorCode): boolean {
  return [
    "DB_UNREACHABLE",
    "DB_QUOTA_EXCEEDED",
    "DB_TIMEOUT",
    "SERVICE_UNAVAILABLE",
    "CIRCUIT_BREAKER_OPEN",
    "RATE_LIMITED",
  ].includes(code);
}

/**
 * Get retry-after delay for retryable errors
 */
function getRetryAfterSeconds(code: ErrorCode): number | undefined {
  switch (code) {
    case "DB_UNREACHABLE":
    case "DB_QUOTA_EXCEEDED":
    case "DB_TIMEOUT":
    case "SERVICE_UNAVAILABLE":
    case "CIRCUIT_BREAKER_OPEN":
      return 60; // 1 minute

    case "RATE_LIMITED":
      return 30; // 30 seconds

    default:
      return undefined;
  }
}

export interface CreateErrorOptions {
  message?: string; // Override default message
  retryAfterSeconds?: number; // Override default retry delay
  requestId?: string; // Use existing request ID
}

/**
 * Create a standardized error response
 */
export function createErrorResponse(
  code: ErrorCode,
  options: CreateErrorOptions = {}
): NextResponse<ApiErrorResponse> {
  const requestId = options.requestId || generateRequestId();
  const message = options.message || getUserMessage(code);
  const retryable = isRetryable(code);
  const retryAfterSeconds =
    options.retryAfterSeconds ?? getRetryAfterSeconds(code);
  const status = getHttpStatus(code);

  const response: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      retryable,
      retryAfterSeconds,
      requestId,
    },
  };

  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };

  // Add Retry-After header for 503 and 429
  if ((status === 503 || status === 429) && retryAfterSeconds) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }

  return NextResponse.json(response, { status, headers });
}

/**
 * Create a standardized success response
 */
export function createSuccessResponse<T>(
  data: T,
  status = 200
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json({ success: true, data }, { status });
}

/**
 * Classify any error (including Prisma, circuit breaker, etc.) into an error code
 */
export function classifyError(error: unknown): {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  requestId: string;
} {
  const requestId = generateRequestId();

  // Circuit breaker open
  if (error instanceof CircuitBreakerOpenError) {
    return {
      code: "CIRCUIT_BREAKER_OPEN",
      message: getUserMessage("CIRCUIT_BREAKER_OPEN"),
      retryable: true,
      retryAfterSeconds: 60,
      requestId,
    };
  }

  // Prisma errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // P1001: Can't reach database; P1017: Server closed the connection
    if (error.code === "P1001" || error.code === "P1017") {
      return {
        code: "DB_UNREACHABLE",
        message: getUserMessage("DB_UNREACHABLE"),
        retryable: true,
        retryAfterSeconds: 60,
        requestId,
      };
    }

    // P1008: Timeout; P2024: Timed out fetching connection from pool
    if (error.code === "P1008" || error.code === "P2024") {
      return {
        code: "DB_TIMEOUT",
        message: getUserMessage("DB_TIMEOUT"),
        retryable: true,
        retryAfterSeconds: 60,
        requestId,
      };
    }

    // P2021 / P2022: Missing table or column (schema mismatch / wrong DB)
    if (error.code === "P2021" || error.code === "P2022") {
      return {
        code: "SERVICE_UNAVAILABLE",
        message: getUserMessage("SERVICE_UNAVAILABLE"),
        retryable: true,
        retryAfterSeconds: 60,
        requestId,
      };
    }

    // P2002: Unique constraint (validation error)
    if (error.code === "P2002") {
      return {
        code: "VALIDATION_ERROR",
        message: "A record with that value already exists.",
        retryable: false,
        requestId,
      };
    }

    // P2025: Record not found
    if (error.code === "P2025") {
      return {
        code: "NOT_FOUND",
        message: getUserMessage("NOT_FOUND"),
        retryable: false,
        requestId,
      };
    }

    // Never allow Prisma's "Invalid `prisma.X()` invocation" prefix to fall
    // through into the client 400 VALIDATION_ERROR substring check.
    return {
      code: "INTERNAL_ERROR",
      message: getUserMessage("INTERNAL_ERROR"),
      retryable: false,
      requestId,
    };
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return {
      code: "DB_UNREACHABLE",
      message: getUserMessage("DB_UNREACHABLE"),
      retryable: true,
      retryAfterSeconds: 60,
      requestId,
    };
  }

  if (
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return {
      code: "INTERNAL_ERROR",
      message: getUserMessage("INTERNAL_ERROR"),
      retryable: false,
      requestId,
    };
  }

  // Check error message for quota issues
  const errorMessage =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  if (
    errorMessage.includes("quota") ||
    errorMessage.includes("billing") ||
    errorMessage.includes("suspended") ||
    errorMessage.includes("project is disabled")
  ) {
    return {
      code: "DB_QUOTA_EXCEEDED",
      message: getUserMessage("DB_QUOTA_EXCEEDED"),
      retryable: true,
      retryAfterSeconds: 60,
      requestId,
    };
  }

  if (
    errorMessage.includes("unauthorized") ||
    errorMessage.includes("not authenticated")
  ) {
    return {
      code: "UNAUTHORIZED",
      message: getUserMessage("UNAUTHORIZED"),
      retryable: false,
      requestId,
    };
  }

  if (
    errorMessage.includes("forbidden") ||
    errorMessage.includes("not authorized")
  ) {
    return {
      code: "FORBIDDEN",
      message: getUserMessage("FORBIDDEN"),
      retryable: false,
      requestId,
    };
  }

  if (errorMessage.includes("not found")) {
    return {
      code: "NOT_FOUND",
      message: getUserMessage("NOT_FOUND"),
      retryable: false,
      requestId,
    };
  }

  if (
    errorMessage.includes("validation") ||
    errorMessage.includes("invalid")
  ) {
    return {
      code: "VALIDATION_ERROR",
      message: getUserMessage("VALIDATION_ERROR"),
      retryable: false,
      requestId,
    };
  }

  // Default to internal error
  return {
    code: "INTERNAL_ERROR",
    message: getUserMessage("INTERNAL_ERROR"),
    retryable: false,
    requestId,
  };
}

/**
 * Helper to log errors server-side with full context
 * Never log this to the client
 */
export function logServerError(
  error: unknown,
  context: {
    route: string;
    requestId: string;
    userId?: string;
    method?: string;
  }
): void {
  console.error(`[API Error] ${context.route}`, {
    requestId: context.requestId,
    userId: context.userId,
    method: context.method,
    errorName: error instanceof Error ? error.name : "Unknown",
    errorMessage: error instanceof Error ? error.message : String(error),
    errorStack: error instanceof Error ? error.stack : undefined,
    prismaCode:
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : undefined,
  });
}

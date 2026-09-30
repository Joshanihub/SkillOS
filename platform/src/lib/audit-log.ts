/**
 * lib/audit-log.ts
 *
 * Comprehensive audit logging system for security and compliance
 * Logs all sensitive operations with full context for forensic analysis
 */

import { prisma } from "./prisma";
import { logger } from "./logger";

export type AuditAction =
  | "skill.access_level_changed"
  | "skill.created"
  | "skill.updated"
  | "skill.deleted"
  | "user.login"
  | "user.logout"
  | "user.registered"
  | "user.plan_changed"
  | "user.deleted"
  | "api_key.created"
  | "api_key.revoked"
  | "payment.created"
  | "payment.completed"
  | "payment.failed"
  | "connector.created"
  | "connector.updated"
  | "connector.deleted"
  | "admin.accessed"
  | "data.exported"
  | "data.deleted"
  | "permission.changed"
  | "workflow.created"
  | "workflow.executed"
  | "rate_limit.updated";

export type AuditSeverity = "info" | "warning" | "critical";

export interface AuditLogEntry {
  action: AuditAction;
  adminId: string;
  targetType: string;
  targetId: string;
  before?: any;
  after?: any;
  ipAddress?: string;
  metadata?: {
    severity?: AuditSeverity;
    userEmail?: string;
    success?: boolean;
    errorMessage?: string;
    details?: Record<string, any>;
  };
}

/**
 * Create an audit log entry for a security-sensitive operation
 *
 * @example
 * await logAudit({
 *   action: "api_key.created",
 *   adminId: session.user.id,
 *   targetType: "api_key",
 *   targetId: apiKey.id,
 *   after: { keyName: "Production API Key", expiresAt: "2025-12-31" },
 *   ipAddress: req.headers.get("x-forwarded-for"),
 *   metadata: { severity: "warning", userEmail: session.user.email }
 * });
 */
export async function logAudit(entry: AuditLogEntry): Promise<void> {
  try {
    // Log to database for persistent audit trail
    await prisma.adminAuditLog.create({
      data: {
        action: entry.action,
        adminId: entry.adminId,
        targetType: entry.targetType,
        targetId: entry.targetId,
        before: entry.before ? JSON.stringify(entry.before) : null,
        after: entry.after ? JSON.stringify(entry.after) : null,
        ipAddress: entry.ipAddress,
      },
    });

    // Also log to structured logger for real-time monitoring
    const logData = {
      audit: true,
      action: entry.action,
      adminId: entry.adminId,
      targetType: entry.targetType,
      targetId: entry.targetId,
      ipAddress: entry.ipAddress,
      ...entry.metadata,
    };

    const severity = entry.metadata?.severity || "info";

    if (severity === "critical") {
      logger.error("AUDIT: Critical security event", logData);
    } else if (severity === "warning") {
      logger.warn("AUDIT: Security event", logData);
    } else {
      logger.info("AUDIT: Operation", logData);
    }
  } catch (error) {
    // Never let audit logging break the main operation
    // But log the failure itself
    logger.error("Failed to create audit log", { error, entry });
  }
}

/**
 * Query audit logs with filters
 */
export async function queryAuditLogs(filters: {
  adminId?: string;
  action?: AuditAction;
  targetType?: string;
  targetId?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
}) {
  const where: any = {};

  if (filters.adminId) {
    where.adminId = filters.adminId;
  }

  if (filters.action) {
    where.action = filters.action;
  }

  if (filters.targetType) {
    where.targetType = filters.targetType;
  }

  if (filters.targetId) {
    where.targetId = filters.targetId;
  }

  if (filters.startDate || filters.endDate) {
    where.createdAt = {};
    if (filters.startDate) where.createdAt.gte = filters.startDate;
    if (filters.endDate) where.createdAt.lte = filters.endDate;
  }

  const logs = await prisma.adminAuditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: filters.limit || 100,
    select: {
      id: true,
      action: true,
      adminId: true,
      targetType: true,
      targetId: true,
      before: true,
      after: true,
      ipAddress: true,
      createdAt: true,
    },
  });

  return logs;
}

/**
 * Get audit summary for an admin
 */
export async function getAdminAuditSummary(adminId: string, days: number = 30) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const logs = await prisma.adminAuditLog.findMany({
    where: {
      adminId,
      createdAt: { gte: since },
    },
    select: {
      action: true,
      createdAt: true,
      targetType: true,
    },
  });

  // Aggregate by action
  const summary: Record<string, number> = {};
  const targetTypeCounts: Record<string, number> = {};

  for (const log of logs) {
    summary[log.action] = (summary[log.action] || 0) + 1;
    targetTypeCounts[log.targetType] = (targetTypeCounts[log.targetType] || 0) + 1;
  }

  return {
    totalEvents: logs.length,
    actionBreakdown: summary,
    targetTypeBreakdown: targetTypeCounts,
    period: { days, since },
  };
}

/**
 * Check for suspicious admin activity patterns
 */
export async function detectSuspiciousAdminActivity(adminId: string): Promise<{
  suspicious: boolean;
  reasons: string[];
}> {
  const reasons: string[] = [];

  // Check for rapid deletion activity
  const recentDeletions = await prisma.adminAuditLog.count({
    where: {
      adminId,
      action: { contains: "deleted" },
      createdAt: { gte: new Date(Date.now() - 3600_000) }, // Last hour
    },
  });

  if (recentDeletions > 10) {
    reasons.push(`High deletion rate: ${recentDeletions} deletions in 1 hour`);
  }

  // Check for mass permission changes
  const permissionChanges = await prisma.adminAuditLog.count({
    where: {
      adminId,
      action: { contains: "permission" },
      createdAt: { gte: new Date(Date.now() - 3600_000) },
    },
  });

  if (permissionChanges > 20) {
    reasons.push(`Unusual permission change rate: ${permissionChanges} changes in 1 hour`);
  }

  // Check for off-hours activity (assuming UTC, adjust as needed)
  const offHoursActivity = await prisma.adminAuditLog.count({
    where: {
      adminId,
      createdAt: {
        gte: new Date(Date.now() - 86400_000), // Last 24 hours
      },
    },
  });

  // This is a simple check - in production, you'd want timezone-aware logic
  const now = new Date();
  const hour = now.getUTCHours();
  if ((hour < 6 || hour > 22) && offHoursActivity > 50) {
    reasons.push(`High off-hours activity: ${offHoursActivity} actions during ${hour}:00 UTC`);
  }

  return {
    suspicious: reasons.length > 0,
    reasons,
  };
}


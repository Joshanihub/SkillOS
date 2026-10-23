import { z } from "zod";
import {
  MAX_PASSPORT_CAPABILITIES,
  MAX_PASSPORT_CAPABILITY_LENGTH,
  MAX_PASSPORT_CONSTRAINT_ENTRIES,
  MAX_PASSPORT_IP_RANGE_LENGTH,
  MAX_PASSPORT_METADATA_TAGS,
  MAX_PASSPORT_RESOURCES,
  MAX_PASSPORT_RESOURCE_LENGTH,
  MAX_PASSPORT_TAG_LENGTH,
  MAX_PASSPORT_TIME_WINDOWS,
  MAX_PASSPORT_TOKEN_LENGTH,
} from "./schema-limits";

export const IssuePassportRequestSchema = z.object({
  agent: z.object({
    name: z.string().min(1).max(100),
    clientId: z.string().min(1).max(100),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    platform: z.enum(["cursor", "claude-desktop", "skillos-sdk", "windsurf", "zed", "custom"]),
  }),
  purpose: z.string().min(10).max(500),
  capabilities: z.array(
    z.string().max(MAX_PASSPORT_CAPABILITY_LENGTH).regex(/^[a-z_]+\.[a-z_]+$/),
  ).max(MAX_PASSPORT_CAPABILITIES).min(1),
  resources: z.array(
    z.string().max(MAX_PASSPORT_RESOURCE_LENGTH).regex(/^[a-z_]+:[a-zA-Z0-9_/*-]+$/),
  ).max(MAX_PASSPORT_RESOURCES).min(1),
  constraints: z.object({
    durationSeconds: z.number().min(60).max(86400 * 30),
    maxSpend: z.object({
      currency: z.string().length(3),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
    }).optional(),
    maxActions: z.number().min(1).max(10000).optional(),
    humanApprovalRequired: z.array(
      z.string().max(MAX_PASSPORT_CAPABILITY_LENGTH),
    ).max(MAX_PASSPORT_CONSTRAINT_ENTRIES).optional(),
    rateLimit: z.object({
      actions: z.number().min(1),
      windowSeconds: z.number().min(1),
    }).optional(),
    allowedIpRanges: z.array(
      z.string().max(MAX_PASSPORT_IP_RANGE_LENGTH),
    ).max(MAX_PASSPORT_CONSTRAINT_ENTRIES).optional(),
    allowedTimeWindows: z.array(z.object({
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      timezone: z.string().max(100),
    })).max(MAX_PASSPORT_TIME_WINDOWS).optional(),
  }),
  parentPassport: z.string().max(MAX_PASSPORT_TOKEN_LENGTH).optional(),
  policyBundleId: z.string().max(100).optional(),
  metadata: z.object({
    issuerContext: z.string().max(1_000).optional(),
    requestIp: z.string().max(MAX_PASSPORT_IP_RANGE_LENGTH).optional(),
    userAgent: z.string().max(500).optional(),
    tags: z.array(
      z.string().max(MAX_PASSPORT_TAG_LENGTH),
    ).max(MAX_PASSPORT_METADATA_TAGS).optional(),
  }).optional(),
});

export const ZkDelegateRequestSchema = z.object({
  parentPassport: z.string().min(1).max(MAX_PASSPORT_TOKEN_LENGTH),
  targetAudience: z.string().min(1).max(255),
  capabilities: z.array(
    z.string().max(MAX_PASSPORT_CAPABILITY_LENGTH),
  ).max(MAX_PASSPORT_CAPABILITIES).min(1),
  resources: z.array(
    z.string().max(MAX_PASSPORT_RESOURCE_LENGTH),
  ).max(MAX_PASSPORT_RESOURCES).min(1),
  validitySeconds: z.number().int().min(60).max(86400).default(3600),
});

import { prisma } from "@/lib/prisma";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";

export const ACCOUNT_DATA_EXPORT_VERSION = "2" as const;

/**
 * Keys that must never cross the account-export boundary. The Prisma selects
 * below already omit these fields; the recursive guard is defense in depth for
 * JSON columns that may contain provider or credential metadata.
 */
const SENSITIVE_EXPORT_KEY = /(?:access|refresh|id|session|bearer)[_-]?token(?:$|[_-])|client[_-]?secret(?:$|[_-])|private[_-]?key(?:$|[_-])|encrypted[_-]?config(?:$|[_-])|key[_-]?hash(?:$|[_-])|api[_-]?key(?:$|[_-])|credential|authorization|password|secret/i;

export type AccountDataExport = {
  exportVersion: typeof ACCOUNT_DATA_EXPORT_VERSION;
  generatedAt: string;
  account: Record<string, unknown>;
  data: Record<string, unknown>;
  exclusions: string[];
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/** Convert Prisma values to JSON while redacting credentials and token material. */
export function sanitizeExportValue(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_EXPORT_KEY.test(key)) return "[redacted]";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => sanitizeExportValue(item));
  if (value && typeof (value as { toJSON?: unknown }).toJSON === "function") {
    return sanitizeExportValue((value as { toJSON: () => unknown }).toJSON());
  }
  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entryValue]) => [
        entryKey,
        sanitizeExportValue(entryValue, entryKey),
      ]),
    );
  }
  return value;
}

/**
 * Read the authenticated user's exportable data in one bounded database
 * operation. Credentials, provider tokens, encrypted connector payloads,
 * private signing keys, and internal administrator audit records are excluded.
 */
export async function buildAccountDataExport(userId: string): Promise<AccountDataExport | null> {
  if (!userId.trim()) return null;

  const exportData = await withCircuitBreaker(async () => {
    const account = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        githubHandle: true,
        bio: true,
        role: true,
        accountStatus: true,
        createdAt: true,
        updatedAt: true,
        // Export linked identity-provider metadata, never OAuth credential/token fields.
        accounts: {
          select: {
            id: true,
            type: true,
            provider: true,
            providerAccountId: true,
          },
        },
        // Attribution is personal data stored against the account and belongs in the access export.
        userAttribution: {
          select: {
            utmSource: true,
            utmMedium: true,
            utmCampaign: true,
            utmContent: true,
            utmTerm: true,
            referrerHost: true,
            landingPath: true,
            touchTimestamp: true,
            consentedAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!account) return null;

    const [
      subscription,
      settings,
      apiKeys,
      connectors,
      workflows,
      answers,
      recordings,
      contributions,
      ratings,
      validations,
      activations,
      memoryRecords,
      projectIntelligenceRecords,
      founderKnowledgeItems,
      decisions,
      paymentAttempts,
      invoices,
      aiCallRecords,
      onboardingProgress,
      approvalRequests,
      actionDelegations,
      deploymentConstitutions,
      assistantFeedback,
      agentSeats,
      registeredAgents,
      mcpServerListings,
      supportTickets,
      organizationMemberships,
      organizationAuditEvents,
      rateLimitUsage,
      sectionViews,
      updateStates,
    ] = await Promise.all([
      prisma.subscription.findUnique({
        where: { userId },
        select: {
          plan: true,
          status: true,
          verticalAddons: true,
          paymentProvider: true,
          billingInterval: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          pausedAt: true,
          cancelAtPeriodEnd: true,
          trialEndsAt: true,
          createdAt: true,
          updatedAt: true,
          addons: { select: { id: true, addonType: true, quantity: true, monthlyPriceUsd: true, activatedAt: true, deactivatedAt: true, createdAt: true, updatedAt: true } },
        },
      }),
      prisma.userSettings.findUnique({ where: { userId } }),
      prisma.apiKey.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, keyPrefix: true, scope: true, lastUsedAt: true, expiresAt: true, revokedAt: true, createdAt: true },
      }),
      prisma.userConnector.findMany({
        where: { userId },
        orderBy: { connectedAt: "asc" },
        select: {
          id: true,
          testedAt: true,
          verificationLevel: true,
          connectedAt: true,
          revokedAt: true,
          connector: { select: { name: true, slug: true, authType: true } },
        },
      }),
      prisma.workflow.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
          triggerType: true,
          githubRepository: true,
          definition: true,
          requiresApproval: true,
          createdAt: true,
          updatedAt: true,
          runs: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              status: true,
              input: true,
              output: true,
              error: true,
              startedAt: true,
              finishedAt: true,
              createdAt: true,
              events: { orderBy: { createdAt: "asc" }, select: { id: true, type: true, message: true, metadata: true, createdAt: true } },
              attempts: { orderBy: { attempt: "asc" }, select: { id: true, attempt: true, status: true, error: true, startedAt: true, finishedAt: true } },
            },
          },
          inboundEvents: { orderBy: { createdAt: "asc" }, select: { id: true, deliveryId: true, eventType: true, payloadHash: true, createdAt: true } },
        },
      }),
      prisma.answerRecord.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          question: true,
          industry: true,
          what: true,
          why: true,
          when: true,
          how: true,
          limitations: true,
          requiresCaution: true,
          createdAt: true,
          evidence: { orderBy: { retrievedAt: "asc" }, select: { id: true, title: true, url: true, snippet: true, score: true, publishedAt: true, retrievedAt: true } },
          claims: { orderBy: { id: "asc" }, select: { id: true, content: true, status: true, evidenceIndexes: true } },
        },
      }),
      prisma.skillRecording.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          title: true,
          domain: true,
          vertical: true,
          status: true,
          transcript: true,
          extractedAt: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          draft: {
            select: {
              id: true,
              component1: true,
              component2: true,
              component3: true,
              component4: true,
              component5: true,
              component6: true,
              component7: true,
              component8: true,
              component9: true,
              component10: true,
              component11: true,
              component12: true,
              component13: true,
              test1Result: true,
              test2Result: true,
              test3Result: true,
              validatedAt: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      }),
      prisma.contribution.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, type: true, status: true, skillName: true, description: true, sourceContent: true, artifactSha256: true, securityReport: true, prUrl: true, reviewNotes: true, createdAt: true, updatedAt: true } }),
      prisma.rating.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, skillId: true, score: true, comment: true, createdAt: true, updatedAt: true } }),
      prisma.validationResult.findMany({ where: { userId }, orderBy: { validatedAt: "asc" }, select: { id: true, skillId: true, modelUsed: true, modelTier: true, test1Result: true, test1Prompt: true, test1Notes: true, test2Result: true, test2Prompt: true, test2Notes: true, test3Result: true, test3Prompt: true, test3Notes: true, overallResult: true, regressionNotes: true, validatedAt: true } }),
      prisma.skillActivation.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, skillName: true, apiKeyId: true, source: true, createdAt: true } }),
      prisma.memoryRecord.findMany({ where: { userId }, orderBy: { timestamp: "asc" }, select: { id: true, title: true, category: true, content: true, tags: true, isSeeded: true, authorSkill: true, timestamp: true } }),
      prisma.projectIntelligenceRecord.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, content: true, sources: true, createdAt: true } }),
      prisma.founderKnowledgeItem.findMany({ where: { ownerId: userId }, orderBy: { sharedAt: "asc" }, select: { id: true, sourceUrl: true, mediaContentType: true, mediaBytes: true, sourceType: true, rawContent: true, extractedContent: true, topics: true, linkedSkills: true, visibility: true, ingestionStatus: true, ingestionError: true, sharedAt: true, updatedAt: true } }),
      prisma.decisionRecord.findMany({ where: { OR: [{ humanDecidedById: userId }, { outcomeRecordedById: userId }] }, orderBy: { createdAt: "asc" }, select: { id: true, type: true, context: true, aiModel: true, aiRecommendation: true, aiReasoning: true, aiConfidence: true, aiEvidenceCited: true, aiWarningsIssued: true, humanDecision: true, humanDecisionConfidence: true, humanStatedReason: true, humanOutcomePrediction: true, humanDecidedAt: true, alignedWithAi: true, outcomeDescription: true, outcomeAiWasCorrect: true, outcomeHumanWasCorrect: true, outcomeLearned: true, outcomeRecordedAt: true, reviewed: true, reviewNotes: true, createdAt: true } }),
      prisma.paymentAttempt.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, provider: true, reference: true, plan: true, interval: true, expectedAmount: true, currency: true, status: true, failureCode: true, verifiedAt: true, createdAt: true, updatedAt: true } }),
      prisma.invoice.findMany({ where: { userId }, orderBy: { issuedAt: "asc" }, select: { id: true, reference: true, amount: true, currency: true, plan: true, interval: true, issuedAt: true, periodStart: true, periodEnd: true, taxRate: true, subtotal: true, tax: true, total: true, status: true, pdfUrl: true, emailSentAt: true, createdAt: true, updatedAt: true, refunds: { select: { id: true, refundReference: true, transactionReference: true, amount: true, currency: true, status: true, providerProcessedAt: true, recordedAt: true } } } }),
      prisma.aiCallRecord.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, feature: true, provider: true, model: true, inputTokens: true, outputTokens: true, cacheHit: true, costMicrousd: true, pricingStatus: true, status: true, latencyMs: true, createdAt: true } }),
      prisma.onboardingProgress.findUnique({ where: { userId }, select: { apiKeyCreatedAt: true, registryOpenedAt: true, dismissedAt: true, createdAt: true, updatedAt: true } }),
      prisma.approvalRequest.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, idempotencyKey: true, sessionId: true, deploymentId: true, action: true, description: true, details: true, status: true, requiredConfirmation: true, delegationAllowed: true, delegationScope: true, userDelegated: true, expiresAt: true, resolvedAt: true, createdAt: true } }),
      prisma.userActionDelegation.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, deploymentId: true, action: true, scope: true, createdAt: true, revokedAt: true } }),
      prisma.deploymentConstitution.findMany({ where: { ownerId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, deploymentId: true, model: true, version: true, status: true, issuedBy: true, issuedAt: true, reviewDate: true, authorizedDomains: true, dataAccessRead: true, dataAccessWrite: true, dataAccessProhibited: true, externalSystemsAllowed: true, externalSystemsProhibited: true, approvalRequirements: true, behavioralConstraints: true, incidentResponse: true, validationReport: true, containmentRating: true, containmentInteractionCount: true, publishedAt: true, createdAt: true, updatedAt: true } }),
      prisma.assistantFeedback.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, source: true, feedbackKey: true, rating: true, reasonCategory: true, userComment: true, messageQuery: true, currentPath: true, createdAt: true, expiresAt: true } }),
      prisma.agentSeat.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, seatCode: true, displayName: true, description: true, status: true, skillName: true, config: true, createdAt: true, executions: { orderBy: { startedAt: "asc" }, select: { id: true, workflowId: true, runId: true, status: true, input: true, output: true, logs: true, metadata: true, pausedReason: true, startedAt: true, completedAt: true } } } }),
      prisma.agentRegistration.findMany({ where: { ownerId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, agentId: true, name: true, platform: true, version: true, description: true, capabilities: true, isApproved: true, isSuspended: true, createdAt: true, updatedAt: true } }),
      prisma.mcpServerListing.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, description: true, repositoryUrl: true, installCommand: true, toolList: true, scanResult: true, trustScore: true, status: true, installCount: true, reviewedAt: true, quarantineReason: true, createdAt: true, updatedAt: true } }),
      prisma.supportTicket.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, ticketNumber: true, name: true, email: true, category: true, subject: true, message: true, priority: true, status: true, createdAt: true, updatedAt: true, responses: { orderBy: { createdAt: "asc" }, select: { id: true, authorRole: true, authorName: true, message: true, createdAt: true } } } }),
      prisma.orgMembership.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { id: true, orgId: true, role: true, invitedAt: true, joinedAt: true, org: { select: { slug: true, name: true, description: true, website: true, verified: true, plan: true, createdAt: true } } } }),
      prisma.organizationAuditEvent.findMany({ where: { actorUserId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, orgId: true, action: true, targetType: true, targetId: true, details: true, createdAt: true } }),
      prisma.rateLimitUsage.findMany({ where: { userId }, orderBy: { date: "asc" }, select: { id: true, date: true, skillAccessLevel: true, count: true, skillBreakdown: true, updatedAt: true } }),
      prisma.userSectionView.findMany({ where: { userId }, orderBy: { section: "asc" }, select: { id: true, section: true, lastViewedAt: true } }),
      prisma.userUpdateState.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { eventId: true, seenAt: true, readAt: true, createdAt: true, updatedAt: true } }),
    ]);

    return {
      account,
      subscription,
      settings,
      apiKeys,
      connectors,
      workflows,
      answers,
      recordings,
      contributions,
      ratings,
      validations,
      activations,
      memoryRecords,
      projectIntelligenceRecords,
      founderKnowledgeItems,
      decisions,
      paymentAttempts,
      invoices,
      aiCallRecords,
      onboardingProgress,
      approvalRequests,
      actionDelegations,
      deploymentConstitutions,
      assistantFeedback,
      agentSeats,
      registeredAgents,
      mcpServerListings,
      supportTickets,
      organizationMemberships,
      organizationAuditEvents,
      rateLimitUsage,
      sectionViews,
      updateStates,
    };
  });

  if (!exportData) return null;
  const sanitized = sanitizeExportValue(exportData) as Record<string, unknown>;
  return {
    exportVersion: ACCOUNT_DATA_EXPORT_VERSION,
    generatedAt: new Date().toISOString(),
    account: sanitized.account as Record<string, unknown>,
    data: Object.fromEntries(Object.entries(sanitized).filter(([key]) => key !== "account")),
    exclusions: [
      "OAuth access, refresh, and identity tokens",
      "API-key hashes and plaintext secrets",
      "Encrypted connector credentials and private signing keys",
      "Internal administrator audit records and system-owned registry records",
      "Private CAS object keys and provider credential material",
    ],
  };
}

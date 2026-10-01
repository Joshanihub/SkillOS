/**
 * POST /api/agent-passport/issue
 * 
 * Issue a new Agent Passport with capability delegation
 * 
 * Authentication: Required (session user becomes subject)
 * Authorization: User must have authority to delegate capabilities
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { issuePassport } from '@/lib/agent-passport/issue';
import { verifyPassport } from '@/lib/agent-passport/verify';
import { sha256 } from '@/lib/agent-passport/crypto';
import type { IssuePassportRequest } from '@/lib/agent-passport/types';
import { z } from 'zod';

// Validation schema
const IssuePassportSchema = z.object({
  agent: z.object({
    name: z.string().min(1).max(100),
    clientId: z.string().min(1).max(100),
    version: z.string().regex(/^\d+\.\d+\.\d+$/), // Semantic version
    platform: z.enum(['cursor', 'claude-desktop', 'skillos-sdk', 'windsurf', 'zed', 'custom']),
  }),
  purpose: z.string().min(10).max(500),
  capabilities: z.array(z.string().regex(/^[a-z_]+\.[a-z_]+$/)).min(1).max(50),
  resources: z.array(z.string().regex(/^[a-z_]+:[a-zA-Z0-9_/*-]+$/)).min(1).max(100),
  constraints: z.object({
    durationSeconds: z.number().min(60).max(86400 * 30), // 1 min to 30 days
    maxSpend: z.object({
      currency: z.string().length(3),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
    }).optional(),
    maxActions: z.number().min(1).max(10000).optional(),
    humanApprovalRequired: z.array(z.string()).optional(),
    rateLimit: z.object({
      actions: z.number().min(1),
      windowSeconds: z.number().min(1),
    }).optional(),
    allowedIpRanges: z.array(z.string()).optional(),
    allowedTimeWindows: z.array(z.object({
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      timezone: z.string(),
    })).optional(),
  }),
  parentPassport: z.string().optional(),
  policyBundleId: z.string().optional(),
  metadata: z.object({
    issuerContext: z.string().optional(),
    requestIp: z.string().optional(),
    userAgent: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }).optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Authenticate
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Parse and validate request
    const body = await request.json();
    const validationResult = IssuePassportSchema.safeParse(body);
    
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid request format',
          code: 'VALIDATION_FAILED',
          details: validationResult.error.errors,
        },
        { status: 400 }
      );
    }

    const issueRequest: IssuePassportRequest = validationResult.data;

    // Get or create agent registration
    let agentRegistration = await prisma.agentRegistration.findFirst({
      where: {
        name: issueRequest.agent.name,
        platform: issueRequest.agent.platform,
        ownerId: session.user.id,
      },
    });

    if (!agentRegistration) {
      // Register new agent
      agentRegistration = await prisma.agentRegistration.create({
        data: {
          agentId: `agent_${crypto.randomUUID().replace(/-/g, '')}`,
          name: issueRequest.agent.name,
          platform: issueRequest.agent.platform,
          version: issueRequest.agent.version,
          ownerId: session.user.id,
          description: issueRequest.purpose,
          capabilities: issueRequest.capabilities,
          isApproved: true, // Auto-approve for owner's agents
        },
      });
    }

    // Get policy bundle if specified
    let policyHash = 'default';
    let policyName = 'Default Policy';
    
    if (issueRequest.policyBundleId) {
      const policyBundle = await prisma.policyBundle.findUnique({
        where: { id: issueRequest.policyBundleId },
      });

      if (!policyBundle) {
        return NextResponse.json(
          { error: 'Policy bundle not found', code: 'POLICY_NOT_FOUND' },
          { status: 404 }
        );
      }

      // Check if user can use this policy
      if (!policyBundle.isPublic && policyBundle.orgId !== session.user.id) {
        return NextResponse.json(
          { error: 'Access denied to policy bundle', code: 'POLICY_ACCESS_DENIED' },
          { status: 403 }
        );
      }

      policyHash = policyBundle.policyHash;
      policyName = policyBundle.name;

      // Validate capabilities against policy
      const deniedCapabilities = issueRequest.capabilities.filter(cap =>
        policyBundle.deniedCapabilities.includes(cap)
      );

      if (deniedCapabilities.length > 0) {
        return NextResponse.json(
          {
            error: 'Policy denies requested capabilities',
            code: 'CAPABILITY_DENIED',
            deniedCapabilities,
          },
          { status: 403 }
        );
      }

      const exceededCapabilities = issueRequest.capabilities.filter(cap =>
        !policyBundle.allowedCapabilities.includes(cap)
      );

      if (exceededCapabilities.length > 0) {
        return NextResponse.json(
          {
            error: 'Capabilities exceed policy bundle scope',
            code: 'CAPABILITY_EXCEEDED',
            exceededCapabilities,
          },
          { status: 403 }
        );
      }
    } else {
      // Generate policy hash from request
      const policyDoc = JSON.stringify({
        capabilities: issueRequest.capabilities,
        resources: issueRequest.resources,
        constraints: issueRequest.constraints,
      });
      policyHash = await sha256(policyDoc);
    }

    // Get active signing key
    const signingKey = await prisma.ed25519KeyPair.findFirst({
      where: {
        purpose: 'passport_signing',
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!signingKey) {
      return NextResponse.json(
        { error: 'No active signing key available', code: 'SIGNING_KEY_UNAVAILABLE' },
        { status: 503 }
      );
    }

    // Prepare key lookup for delegation verification
    const lookupPublicKey = async (keyId: string) => {
      const key = await prisma.ed25519KeyPair.findUnique({
        where: { keyId },
        select: { publicKey: true, isActive: true },
      });
      return key?.isActive ? key.publicKey : null;
    };

    // Prepare revocation check
    const checkRevocation = async (jti: string, issuedAt: number) => {
      const passport = await prisma.agentPassport.findUnique({
        where: { jti },
        select: { isRevoked: true, revocationEpoch: true },
      });
      
      if (!passport) return false;
      if (passport.isRevoked) return true;
      if (passport.revocationEpoch && issuedAt < passport.revocationEpoch) return true;
      
      return false;
    };

    // Issue passport
    const result = await issuePassport(
      issueRequest,
      session.user.id, // issuer
      session.user.id, // subject (user delegating to agent)
      {
        privateKey: signingKey.privateKey,
        publicKey: signingKey.publicKey,
        keyId: signingKey.keyId,
        createdAt: signingKey.createdAt,
        expiresAt: signingKey.expiresAt || undefined,
      },
      'skillos-platform', // audience
      policyHash,
      policyName,
      lookupPublicKey,
      checkRevocation
    );

    if (!result.success) {
      return NextResponse.json(
        { error: result.error, code: 'ISSUANCE_FAILED' },
        { status: 400 }
      );
    }

    // Store passport in database
    const now = new Date();
    const expiresAt = new Date(now.getTime() + issueRequest.constraints.durationSeconds * 1000);

    const passportRecord = await prisma.agentPassport.create({
      data: {
        jti: result.jti,
        issuer: session.user.id,
        subject: session.user.id,
        audience: 'skillos-platform',
        issuedAt: now,
        expiresAt,
        agentId: agentRegistration.id,
        clientId: issueRequest.agent.clientId,
        purpose: issueRequest.purpose,
        capabilities: issueRequest.capabilities,
        resources: issueRequest.resources,
        constraints: issueRequest.constraints as any,
        policyVersion: policyHash,
        policyName,
        delegationDepth: 0, // Will be updated if parent exists
        issuerContext: issueRequest.metadata?.issuerContext || 'web-ui',
        requestIp: issueRequest.metadata?.requestIp || request.headers.get('x-forwarded-for') || undefined,
        userAgent: issueRequest.metadata?.userAgent || request.headers.get('user-agent') || undefined,
        tags: issueRequest.metadata?.tags || [],
        signingKeyId: signingKey.id,
        signature: result.passport.split('.')[2],
      },
    });

    return NextResponse.json({
      success: true,
      passport: result.passport,
      passportId: passportRecord.id,
      jti: result.jti,
      expiresAt: expiresAt.toISOString(),
      agentId: agentRegistration.agentId,
    });

  } catch (error) {
    console.error('[passport-issue] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

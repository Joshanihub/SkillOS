/**
 * POST /api/agent-passport/keys
 * 
 * Generate or rotate Ed25519 signing keys
 * 
 * Authentication: Required (admin only)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { generateKeyPair } from '@/lib/agent-passport/crypto';
import { z } from 'zod';

const GenerateKeySchema = z.object({
  purpose: z.enum(['passport_signing', 'receipt_signing', 'delegation']),
  expiresInDays: z.number().min(1).max(730).optional(), // Max 2 years
});

/**
 * POST - Generate new keypair
 */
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

    // Admin only
    if (session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Parse request
    const body = await request.json();
    const validationResult = GenerateKeySchema.safeParse(body);
    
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

    const { purpose, expiresInDays } = validationResult.data;

    // Generate key ID
    const keyId = `key_${purpose}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

    // Generate Ed25519 keypair
    const keypair = await generateKeyPair(keyId);

    // Calculate expiration
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 86400 * 1000)
      : null;

    // Store in database
    const keyRecord = await prisma.ed25519KeyPair.create({
      data: {
        keyId: keypair.keyId,
        privateKey: Buffer.from(keypair.privateKey),
        publicKey: Buffer.from(keypair.publicKey),
        purpose,
        isActive: true,
        expiresAt,
      },
    });

    // Log key generation
    await prisma.adminAuditLog.create({
      data: {
        userId: session.user.id,
        action: 'key_generated',
        resourceType: 'ed25519_keypair',
        resourceId: keyRecord.id,
        details: {
          keyId,
          purpose,
          expiresAt: expiresAt?.toISOString(),
        },
        ipAddress: request.headers.get('x-forwarded-for') || undefined,
        userAgent: request.headers.get('user-agent') || undefined,
      },
    });

    return NextResponse.json({
      success: true,
      keyId,
      purpose,
      publicKey: Buffer.from(keypair.publicKey).toString('hex'),
      createdAt: keyRecord.createdAt.toISOString(),
      expiresAt: expiresAt?.toISOString(),
      message: 'Ed25519 keypair generated successfully',
    });

  } catch (error) {
    console.error('[passport-keys] Generation error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

/**
 * GET - List active keys
 */
export async function GET(request: NextRequest) {
  try {
    // Authenticate
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Admin only
    if (session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    // Get all keys
    const keys = await prisma.ed25519KeyPair.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        keyId: true,
        purpose: true,
        isActive: true,
        createdAt: true,
        expiresAt: true,
        rotatedAt: true,
        rotatedToKeyId: true,
        publicKey: true,
        _count: {
          select: {
            issuedPassports: true,
            evidenceReceipts: true,
          },
        },
      },
    });

    return NextResponse.json({
      keys: keys.map(key => ({
        id: key.id,
        keyId: key.keyId,
        purpose: key.purpose,
        isActive: key.isActive,
        createdAt: key.createdAt.toISOString(),
        expiresAt: key.expiresAt?.toISOString(),
        rotatedAt: key.rotatedAt?.toISOString(),
        rotatedToKeyId: key.rotatedToKeyId,
        publicKey: key.publicKey.toString('hex'),
        usage: {
          issuedPassports: key._count.issuedPassports,
          evidenceReceipts: key._count.evidenceReceipts,
        },
      })),
    });

  } catch (error) {
    console.error('[passport-keys] List error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

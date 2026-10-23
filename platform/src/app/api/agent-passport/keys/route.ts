/**
 * POST /api/agent-passport/keys
 * 
 * Generate or rotate Ed25519 signing keys
 * 
 * Authentication: Required (admin only)
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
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
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Admin only
    if (session.user.role !== 'platform_owner') {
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
          details: validationResult.error.issues,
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
        adminId: session.user.id,
        action: 'key_generated',
        targetType: 'ed25519_keypair',
        targetId: keyRecord.id,
        after: JSON.stringify({
          keyId,
          purpose,
          expiresAt: expiresAt?.toISOString(),
        }),
        ipAddress: request.headers.get('x-forwarded-for') || undefined,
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
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Admin only
    if (session.user.role !== 'platform_owner') {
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

const PatchKeySchema = z.object({
  keyId: z.string().min(1),
  action: z.enum(['deactivate']),
});

/**
 * PATCH - Deactivate an Ed25519 signing key
 */
export async function PATCH(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    if (session.user.role !== 'platform_owner') {
      return NextResponse.json(
        { error: 'Admin access required', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validationResult = PatchKeySchema.safeParse(body);
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid request format',
          code: 'VALIDATION_FAILED',
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const { keyId, action } = validationResult.data;

    const existingKey = await prisma.ed25519KeyPair.findUnique({
      where: { keyId },
    });

    if (!existingKey) {
      return NextResponse.json(
        { error: 'Key not found', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    if (!existingKey.isActive) {
      return NextResponse.json(
        { error: 'Key is already inactive', code: 'KEY_ALREADY_INACTIVE' },
        { status: 400 }
      );
    }

    if (action === 'deactivate') {
      const now = new Date();
      const updatedKey = await prisma.ed25519KeyPair.update({
        where: { keyId },
        data: {
          isActive: false,
          expiresAt: now,
        },
      });

      await prisma.adminAuditLog.create({
        data: {
          adminId: session.user.id,
          action: 'key_deactivated',
          targetType: 'ed25519_keypair',
          targetId: existingKey.id,
          before: JSON.stringify({ keyId, isActive: existingKey.isActive, expiresAt: existingKey.expiresAt }),
          after: JSON.stringify({ keyId, isActive: false, expiresAt: updatedKey.expiresAt?.toISOString() }),
          ipAddress: request.headers.get('x-forwarded-for') || undefined,
        },
      });

      return NextResponse.json({
        success: true,
        keyId,
        isActive: false,
        expiresAt: updatedKey.expiresAt?.toISOString(),
        message: 'Key deactivated successfully',
      });
    }

    return NextResponse.json(
      { error: 'Unsupported action', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  } catch (error) {
    console.error('[passport-keys] Deactivate error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}


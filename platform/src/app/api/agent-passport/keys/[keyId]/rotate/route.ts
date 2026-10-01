/**
 * POST /api/agent-passport/keys/[keyId]/rotate
 * 
 * Rotate a signing key (deactivate old, generate new)
 * 
 * Authentication: Required (admin only)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { generateKeyPair } from '@/lib/agent-passport/crypto';

export async function POST(
  request: NextRequest,
  { params }: { params: { keyId: string } }
) {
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

    const { keyId } = params;

    // Find existing key
    const oldKey = await prisma.ed25519KeyPair.findUnique({
      where: { keyId },
    });

    if (!oldKey) {
      return NextResponse.json(
        { error: 'Key not found', code: 'KEY_NOT_FOUND' },
        { status: 404 }
      );
    }

    if (!oldKey.isActive) {
      return NextResponse.json(
        { error: 'Key is already inactive', code: 'KEY_INACTIVE' },
        { status: 400 }
      );
    }

    // Generate new keypair
    const newKeyId = `key_${oldKey.purpose}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const newKeypair = await generateKeyPair(newKeyId);

    // Calculate expiration (inherit from old key or default to 1 year)
    const expiresAt = oldKey.expiresAt
      ? new Date(Date.now() + (oldKey.expiresAt.getTime() - oldKey.createdAt.getTime()))
      : new Date(Date.now() + 365 * 86400 * 1000);

    // Create new key
    const newKey = await prisma.ed25519KeyPair.create({
      data: {
        keyId: newKeypair.keyId,
        privateKey: Buffer.from(newKeypair.privateKey),
        publicKey: Buffer.from(newKeypair.publicKey),
        purpose: oldKey.purpose,
        isActive: true,
        expiresAt,
      },
    });

    // Deactivate old key
    await prisma.ed25519KeyPair.update({
      where: { keyId },
      data: {
        isActive: false,
        rotatedAt: new Date(),
        rotatedToKeyId: newKeyId,
      },
    });

    // Log rotation
    await prisma.adminAuditLog.create({
      data: {
        userId: session.user.id,
        action: 'key_rotated',
        resourceType: 'ed25519_keypair',
        resourceId: oldKey.id,
        details: {
          oldKeyId: keyId,
          newKeyId,
          purpose: oldKey.purpose,
        },
        ipAddress: request.headers.get('x-forwarded-for') || undefined,
        userAgent: request.headers.get('user-agent') || undefined,
      },
    });

    return NextResponse.json({
      success: true,
      oldKeyId: keyId,
      newKeyId,
      purpose: oldKey.purpose,
      publicKey: Buffer.from(newKeypair.publicKey).toString('hex'),
      createdAt: newKey.createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      message: 'Key rotated successfully. Old key deactivated, new key active.',
    });

  } catch (error) {
    console.error('[passport-keys-rotate] Rotation error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

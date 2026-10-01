/**
 * Initialize Agent Passport signing keys
 * 
 * Generates initial Ed25519 keypairs for passport and receipt signing
 * Run once during platform setup or after database reset
 * 
 * Usage: npx tsx scripts/init-passport-keys.ts
 */

import { PrismaClient } from '@prisma/client';
import { generateKeyPair } from '../src/lib/agent-passport/crypto';

const prisma = new PrismaClient();

async function main() {
  console.log('🔐 Initializing Agent Passport signing keys...\n');

  // Check if keys already exist
  const existingKeys = await prisma.ed25519KeyPair.findMany({
    where: { isActive: true },
  });

  if (existingKeys.length > 0) {
    console.log('⚠️  Active keys already exist:');
    existingKeys.forEach(key => {
      console.log(`   - ${key.keyId} (${key.purpose})`);
    });
    console.log('\nSkipping key generation. Use rotation endpoint to create new keys.\n');
    return;
  }

  // Generate passport signing key
  console.log('Generating passport signing key...');
  const passportKeyId = `key_passport_signing_${Date.now()}`;
  const passportKey = await generateKeyPair(passportKeyId);

  await prisma.ed25519KeyPair.create({
    data: {
      keyId: passportKey.keyId,
      privateKey: Buffer.from(passportKey.privateKey),
      publicKey: Buffer.from(passportKey.publicKey),
      purpose: 'passport_signing',
      isActive: true,
      expiresAt: new Date(Date.now() + 365 * 86400 * 1000), // 1 year
    },
  });

  console.log(`✅ Created passport signing key: ${passportKeyId}`);
  console.log(`   Public key: ${Buffer.from(passportKey.publicKey).toString('hex').slice(0, 32)}...`);

  // Generate receipt signing key
  console.log('\nGenerating receipt signing key...');
  const receiptKeyId = `key_receipt_signing_${Date.now()}`;
  const receiptKey = await generateKeyPair(receiptKeyId);

  await prisma.ed25519KeyPair.create({
    data: {
      keyId: receiptKey.keyId,
      privateKey: Buffer.from(receiptKey.privateKey),
      publicKey: Buffer.from(receiptKey.publicKey),
      purpose: 'receipt_signing',
      isActive: true,
      expiresAt: new Date(Date.now() + 365 * 86400 * 1000), // 1 year
    },
  });

  console.log(`✅ Created receipt signing key: ${receiptKeyId}`);
  console.log(`   Public key: ${Buffer.from(receiptKey.publicKey).toString('hex').slice(0, 32)}...`);

  console.log('\n✨ Agent Passport keys initialized successfully!\n');
  console.log('Next steps:');
  console.log('1. Run database migration: npx prisma migrate dev');
  console.log('2. Start the platform: npm run dev');
  console.log('3. Issue your first passport via /api/agent-passport/issue\n');
}

main()
  .catch((error) => {
    console.error('❌ Error initializing keys:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

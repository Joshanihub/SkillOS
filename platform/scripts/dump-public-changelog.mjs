import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';

const prisma = new PrismaClient({
  datasources: { db: { url: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev' } },
});

async function main() {
  const entries = await prisma.changelogEntry.findMany({
    where: { visibility: 'PUBLIC' },
    orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      version: true,
      type: true,
      title: true,
      description: true,
      releaseDate: true,
      createdAt: true,
      affectedSections: true,
      commitHash: true,
    },
  });

  console.log(`Loaded ${entries.length} PUBLIC changelog entries.`);
  fs.writeFileSync('evidence/raw/changelog-public-entries.json', JSON.stringify(entries, null, 2), 'utf8');
}

main().catch(console.error).finally(() => prisma.$disconnect());


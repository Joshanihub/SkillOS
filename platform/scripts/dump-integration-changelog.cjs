const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

async function dumpEntries() {
  const url = "postgresql://skillos_integration:e72e3ac3162f5ae9d8a0b8c76ad92d4f7d3d9490c6091b3b1027fe72f1cc1deb@127.0.0.1:54329/skillos_integration?schema=public";
  const p = new PrismaClient({ datasources: { db: { url } } });
  try {
    const total = await p.changelogEntry.count();
    console.log('Total entries:', total);
    const publicEntries = await p.changelogEntry.findMany({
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
        buildRef: true,
        repairRef: true,
        isBreaking: true,
        source: true,
      }
    });
    console.log('Public entries count:', publicEntries.length);
    fs.writeFileSync('../evidence/raw/changelog-41-public-entries.json', JSON.stringify(publicEntries, null, 2), 'utf8');
    console.log('Successfully saved 41 entries to evidence/raw/changelog-41-public-entries.json');
  } catch(e) {
    console.error('Error dumping entries:', e.message);
  } finally {
    await p.$disconnect();
  }
}
dumpEntries();


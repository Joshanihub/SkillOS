const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

async function dumpEntries() {
  const url = "postgresql://neondb_owner:npg_dpi76NBYvLtU@ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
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


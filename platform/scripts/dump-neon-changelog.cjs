const { PrismaClient } = require('@prisma/client');

async function testUrls() {
  const url1 = 'postgresql://neondb_owner:npg_bcROSC8oPT0N@ep-square-poetry-azvjppw3-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
  const p1 = new PrismaClient({ datasources: { db: { url: url1 } } });
  try {
    const c = await p1.changelogEntry.count();
    console.log('ep-square-poetry changelog count:', c);
    const entries = await p1.changelogEntry.findMany({
      where: { visibility: 'PUBLIC' },
      orderBy: [{ releaseDate: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, version: true, title: true, description: true, releaseDate: true, type: true }
    });
    console.log('Found public entries:', entries.length);
    require('fs').writeFileSync('../evidence/raw/changelog-41-public-entries.json', JSON.stringify(entries, null, 2));
    console.log('Saved to evidence/raw/changelog-41-public-entries.json');
  } catch(e) {
    console.log('ep-square-poetry error:', e.message);
  } finally {
    await p1.$disconnect();
  }
}
testUrls();


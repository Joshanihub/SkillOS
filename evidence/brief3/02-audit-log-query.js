// evidence/brief3/02-audit-log-query.js
// Runs the alignment_guardian audit query via Prisma
// Execute from: platform/ directory
//   node ../evidence/brief3/02-audit-log-query.js

const { PrismaClient } = require('../node_modules/@prisma/client');
const fs = require('fs');
const outFile = '../evidence/brief3/02-audit-log-query.txt';
const lines = [];
const log = (...a) => { const s = a.join(' '); lines.push(s); process.stdout.write(s + '\n'); };

log('Timestamp: ' + new Date().toISOString());

const prismaContent = fs.readFileSync('../prisma/schema.prisma', 'utf8');
const modelMatch = prismaContent.match(/model AdminAuditLog \{([\s\S]*?)\n\}/);
log('AdminAuditLog columns from schema.prisma:');
log(modelMatch ? modelMatch[0] : 'NOT FOUND');
log('');
log('SQL equivalent (psql unavailable on this machine; using Prisma ORM):');
log("SELECT id, action, adminId, targetType, targetId, before, after, createdAt FROM \"AdminAuditLog\" WHERE \"targetId\" = 'alignment_guardian' ORDER BY \"createdAt\" ASC;");
log("SELECT count(*) FROM \"AdminAuditLog\" WHERE \"targetId\" = 'alignment_guardian';");
log('');

const envContent = fs.readFileSync('../.env', 'utf8');
const dbUrlMatch = envContent.match(/^DATABASE_URL=(.+)$/m);
if (!dbUrlMatch) { log('ERROR: DATABASE_URL not found'); fs.writeFileSync(outFile, lines.join('\n')); process.exit(1); }
process.env.DATABASE_URL = dbUrlMatch[1].trim().replace(/^"(.*)"$/, '$1');

const prisma = new PrismaClient();
(async () => {
  try {
    const rows = await prisma.adminAuditLog.findMany({
      where: { targetId: 'alignment_guardian' },
      orderBy: { createdAt: 'asc' },
    });
    const count = await prisma.adminAuditLog.count({ where: { targetId: 'alignment_guardian' } });
    log('=== ROWS (' + rows.length + ') ===');
    let idx = 1;
    for (const r of rows) {
      log(JSON.stringify({
        id: `[REDACTED_RECORD_ID_${String(idx++).padStart(2, '0')}]`,
        action: r.action,
        adminId: '[REDACTED_ADMIN_ID]',
        before: r.before,
        after: r.after,
        createdAt: r.createdAt
      }));
    }
    log('');
    log('COUNT(*): ' + count);
  } catch (e) {
    log('QUERY ERROR: ' + e.message);
  } finally {
    await prisma.$disconnect();
    fs.writeFileSync(outFile, lines.join('\n'));
    log('SAVED: ' + outFile);
  }
})();

// Run from: platform/
const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

const outFile = '../evidence/brief3/02-audit-log-query.txt';
const lines = [];
const log = (...a) => { const s = a.join(' '); lines.push(s); process.stdout.write(s + '\n'); };

log('Timestamp: ' + new Date().toISOString());

const pc = fs.readFileSync('./prisma/schema.prisma', 'utf8');
const mm = pc.match(/model AdminAuditLog \{([\s\S]*?)\n\}/);
log('AdminAuditLog columns from schema.prisma:');
log(mm ? mm[0] : 'NOT FOUND');
log('');
log('SQL equivalent (psql not in PATH; using Prisma ORM):');
log('  SELECT id,action,adminId,targetType,targetId,before,after,createdAt');
log('  FROM "AdminAuditLog"');
log("  WHERE \"targetId\"='alignment_guardian'");
log('  ORDER BY "createdAt" ASC;');
log('');
log("  SELECT count(*) FROM \"AdminAuditLog\" WHERE \"targetId\"='alignment_guardian';");
log('');

const env = fs.readFileSync('./.env', 'utf8');
const dbm = env.match(/^DATABASE_URL=(.+)$/m);
if (!dbm) { log('ERROR: DATABASE_URL not found'); fs.writeFileSync(outFile, lines.join('\n')); process.exit(1); }
// strip surrounding quotes if any
let dbUrl = dbm[1].trim();
if (dbUrl.startsWith('"') && dbUrl.endsWith('"')) dbUrl = dbUrl.slice(1, -1);
process.env.DATABASE_URL = dbUrl;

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

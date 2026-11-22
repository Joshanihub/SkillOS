// Run from: platform/
const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');

const outFile = path.resolve(__dirname, '../../evidence/brief3/02-audit-log-query.txt');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const lines = [];
const log = (...a) => { const s = a.join(' '); lines.push(s); process.stdout.write(s + '\n'); };

log('Timestamp: ' + new Date().toISOString());

const schemaPath = fs.existsSync('./prisma/schema.prisma') ? './prisma/schema.prisma' : path.join(__dirname, '../prisma/schema.prisma');
const pc = fs.readFileSync(schemaPath, 'utf8');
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

const { guardDatabaseScript } = require('../../scripts/lib/target.cjs');
const args = process.argv.slice(2);
const targetArgs = args.find(a => a.startsWith('--target=')) ? args : ['--target=temp', ...args];
const { dbUrl } = guardDatabaseScript({
  isWrite: false,
  args: targetArgs,
});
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

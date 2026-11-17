const { execSync } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const LOCAL_COPY_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_neon_copy";

const env = {
  ...process.env,
  DATABASE_URL: LOCAL_COPY_URL,
  DIRECT_URL: LOCAL_COPY_URL,
};

const output = execSync('npx prisma migrate status', {
  cwd: path.join(rootDir, 'platform'),
  env,
  encoding: 'utf8',
});

console.log(output);

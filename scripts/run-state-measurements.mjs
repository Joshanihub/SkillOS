import fs from 'fs';
import path from 'path';

const content = fs.readFileSync(path.resolve('docs/STATE.md'), 'utf8');
console.log(content);

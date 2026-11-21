import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const viewsDir = path.resolve(__dirname, '../../h5/src/views');

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walk(full));
    else if (entry.name.endsWith('.vue')) results.push(full);
  }
  return results;
}

const views = walk(viewsDir);
console.log(`Current views: ${views.length}`);
for (const v of views) {
  console.log('  ' + v.replace(viewsDir + path.sep, ''));
}

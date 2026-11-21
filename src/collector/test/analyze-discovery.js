import fs from 'fs';
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const invalid = d.records.filter(r => !r.original_url || r.original_url.indexOf('http') !== 0);
console.log('Invalid URLs:', invalid.length);
invalid.slice(0, 10).forEach(r => console.log(JSON.stringify(r, null, 2)));

const byHost = {};
for (const r of d.records) {
  try {
    const host = new URL(r.original_url).hostname;
    byHost[host] = (byHost[host] || 0) + 1;
  } catch {
    byHost['INVALID'] = (byHost['INVALID'] || 0) + 1;
  }
}
console.log('\nRecords by host:', JSON.stringify(byHost, null, 2));

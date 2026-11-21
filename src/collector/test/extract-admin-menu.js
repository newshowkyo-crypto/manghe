import fs from 'fs';
const raw = fs.readFileSync('E:\\逆向\\github\\v6max-probe\\admin_menu.json', 'utf8');
const data = JSON.parse(raw);

function walk(items, prefix = '') {
  const results = [];
  for (const item of items) {
    if (item.url && item.url !== 'javascript:;') {
      results.push({ name: item.name, url: item.url });
    }
    if (item.subMenus) {
      results.push(...walk(item.subMenus, prefix + item.name + '/'));
    }
  }
  return results;
}

const pages = walk(data.data);
console.log(`Total admin pages: ${pages.length}`);
for (const p of pages) {
  console.log(`  ${p.name} -> ${p.url}`);
}

fs.writeFileSync('E:\\逆向\\1\\docs\\admin-menu-original.json', JSON.stringify(pages, null, 2));
console.log('\nSaved to docs/admin-menu-original.json');

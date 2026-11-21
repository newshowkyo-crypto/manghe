import fs from 'fs';

const urls = [
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251111/5cb3b963580e2005f9cd032081ffab79.png',
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251111/68aed595f65fc873472d963045a68526.png',
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251111/c70039ca052b739c21e068e9e525e2d6.png',
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251111/325ba6e1d1fe54b5e96e809d82e09b52.png',
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251109/5cd927e5f098c4f68f95595dd3f81aec.png',
  'https://dbchj.oss-cn-beijing.aliyuncs.com/uploads/20251110/1a50fa586e6d7aaa08d6880cc9942c23.png',
];

// 候选替代源：同文件名的其它桶 / 网关路径
const hosts = [
  'aldmh.oss-cn-beijing.aliyuncs.com',
  'dbchj.oss-cn-beijing.aliyuncs.com',
  'v6maxinth5.68api.cn',
  'v6maxint.68api.cn',
  'image.99blog.cn',
];

async function head(url) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 10000);
    const r = await fetch(url, { signal: c.signal, method: 'GET', redirect: 'follow' });
    clearTimeout(t);
    const buf = Buffer.from(await r.arrayBuffer());
    return { code: r.status, len: buf.length, type: r.headers.get('content-type') };
  } catch (e) {
    return { code: 'ERR', len: 0, type: String(e.message).slice(0, 40) };
  }
}

console.log('=== 原始 dbchj ===');
for (const u of urls) {
  const r = await head(u);
  console.log(`${r.code}  ${String(r.len).padStart(7)}  ${u.slice(-52)}`);
}

console.log('\n=== 尝试其它桶同路径 ===');
for (const u of urls.slice(0, 2)) {
  const p = u.replace('https://dbchj.oss-cn-beijing.aliyuncs.com', '');
  for (const h of hosts.filter(x => x !== 'dbchj.oss-cn-beijing.aliyuncs.com')) {
    const cand = `https://${h}${p}`;
    const r = await head(cand);
    if (r.code === 200) console.log(`  ✅ 200 ${String(r.len).padStart(8)}  ${cand}`);
    else console.log(`  ${r.code}  ${cand.slice(0, 92)}`);
  }
}

console.log('\n=== 尝试目标站代理路径 ===');
for (const u of urls.slice(0, 3)) {
  const p = u.replace('https://dbchj.oss-cn-beijing.aliyuncs.com', '');
  for (const base of ['http://v6maxinth5.68api.cn', 'https://v6maxint.68api.cn']) {
    const cand = `${base}${p}`;
    const r = await head(cand);
    console.log(`  ${r.code}  ${cand.slice(0, 96)}`);
  }
}

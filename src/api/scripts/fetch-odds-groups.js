/**
 * 从源站 API 拉取所有概率组的等级明细
 * 接口：/api/common/get_blind_box_odds?odds_group_id=<gid>&lang=zh-CN
 */
import fs from 'fs';

const BASE = 'https://v6maxint.68api.cn';

// 已知 group_id（来自后台盲盒列表 + 快照）
const GROUPS = new Set([
  126, 127, 130, 135, 136, 137, 147,
  // 试探性扩展
  100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110,
  111, 112, 113, 114, 115, 116, 117, 118, 119, 120,
  121, 122, 123, 124, 125, 128, 129, 131, 132, 133, 134,
  138, 139, 140, 141, 142, 143, 144, 145, 146, 148, 149, 150,
  151, 152, 153, 154, 155,
]);

async function get(url) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 15000);
    const r = await fetch(url, {
      signal: c.signal,
      headers: {
        'Accept': 'application/json',
        'Referer': 'https://v6maxint.68api.cn/admin/index/index',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    clearTimeout(t);
    const txt = await r.text();
    try { return { status: r.status, json: JSON.parse(txt) }; }
    catch { return { status: r.status, text: txt.slice(0, 200) }; }
  } catch (e) {
    return { status: 'ERR', err: String(e.message).slice(0, 60) };
  }
}

// 先探测接口签名
console.log('=== 探测接口形态 ===');
for (const q of [
  '/api/common/get_blind_box_odds?lang=zh-CN',
  '/api/common/get_blind_box_odds?odds_group_id=135&lang=zh-CN',
  '/api/common/get_blind_box_odds?group_id=135&lang=zh-CN',
]) {
  const r = await get(BASE + q);
  console.log(`\n${q}`);
  console.log('  status:', r.status);
  if (r.json) console.log('  ', JSON.stringify(r.json).slice(0, 400));
  else if (r.text) console.log('  text:', r.text);
}

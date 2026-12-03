// 码池预灌（任务卡 J20）：J06 全部 digital SKU × 200 码（MX-XXXX-XXXX，crypto 随机），幂等
// L07：生产环境拒绝执行——seed_pool 是联调假码，生产真实码走 scripts/import-digital-codes.js
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
const crypto = require('crypto');
const { getDB, init } = require('../lib/db');
const guard = require('../lib/mock-guard');

const PER_SKU = 200;

function codeStr() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MX-${seg()}-${seg()}`;
}

if (guard.isProd() && !guard.mockAllowedInProd()) {
  console.error('[seed-digital-codes] FATAL: 生产环境禁止灌 seed_pool 假码；真实码请用 scripts/import-digital-codes.js --file codes.csv');
  process.exit(1);
}

function main() {
  const db = init();
  const rows = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL').all()
    .map((r) => ({ id: r.id, mx: JSON.parse(r.mx_meta) }))
    .filter((r) => r.mx.fulfill_type === 'digital');
  console.log(`[seed-digital-codes] digital SKU: ${rows.length}`);
  const ins = db.prepare("INSERT OR IGNORE INTO digital_code (goods_id, vendor, code, status) VALUES (?, 'seed_pool', ?, 'available')");
  const cnt = db.prepare("SELECT count(*) c FROM digital_code WHERE goods_id = ? AND status = 'available'");
  let inserted = 0;
  const tx = db.transaction(() => {
    for (const r of rows) {
      const have = cnt.get(r.id).c;
      const need = Math.max(0, PER_SKU - have); // 幂等：只补缺口
      for (let i = 0; i < need; i++) {
        // R08：随机码 UNIQE(code,vendor) 单轮 ~1.6 万行有 ~3-4% 概率内部碰撞（生日悖论），
        // INSERT OR IGNORE 会静默吞掉 1 行 → total 差 1 → 底线判定误 FAIL（N54/N11 flake 实锤）。
        // 碰撞时重生成再插（changes=0 视为碰撞），至多 5 次——幂等语义与码格式不变。
        for (let attempt = 0; attempt < 5; attempt++) {
          const changes = ins.run(r.id, codeStr()).changes;
          if (changes > 0) { inserted += changes; break; }
          if (attempt === 4) throw new Error(`[seed-digital-codes] 码连续 5 次碰撞（概率异常）goods_id=${r.id}`);
        }
      }
    }
  });
  tx();
  const total = db.prepare("SELECT count(*) c FROM digital_code WHERE status = 'available'").get().c;
  console.log(`[seed-digital-codes] 新插 ${inserted}，码池 available=${total}（期望 ≥ ${rows.length}×${PER_SKU}）`);
  if (total < rows.length * PER_SKU) { console.error('[seed-digital-codes] FAIL'); process.exit(1); }
  console.log('[seed-digital-codes] OK');
}

if (require.main === module) main();
module.exports = { main };

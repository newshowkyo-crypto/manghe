/**
 * N54（G-60）：全新库一条命令初始化——从空库到可运行。
 *
 *   MX_DB_PATH=<库路径> node scripts/init-mx-db.js                  # 生产形态（种子后全部盒子下架）
 *   NODE_ENV=production … 需显式 ADMIN_PASSWORD（≥12 位），否则报错退出且不创建任何库文件
 *   MX_DB_PATH=<库路径> node scripts/init-mx-db.js --dev-fixtures   # 非生产 + 开发夹具链（盒子置回在售、测试账号、假码）
 *
 * 流程：建表（schema.sql）→ 逐个执行 migrations/ 全部 .js（打印文件名，数量=目录实际数）
 *   → 生产种子链（盒子/奖品/分类、15+项活动、合规文档草稿）→ 再跑一遍 021（在售盒子才生成国别价）
 *   → 盒子在售状态处理（生产形态统一下架 status=0；带 --dev-fixtures 置回在售）
 *   → 建管理员与权限组 → 自检 → 收尾打印（迁移文件数、country_price 行数、两条链、在售盒子数）。
 * 可重复执行：目标库已有盒子（blind_box id>=8001）时跳过种子链并打印原因。
 */
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径

const path = require('path');
const fs = require('fs');
const { getDB, init, dbPath } = require('../lib/db');

function applyAdminPasswordGuarded(db) {
  const { applyAdminPassword, DEV_DEFAULT } = require('./lib/admin-password');
  const r = applyAdminPassword(db, 'admin');
  if (r.action === 'created' && r.password === DEV_DEFAULT && process.env.NODE_ENV === 'production') {
    // G-93：生产初始化必须显式提供管理员口令——admin-password 的 DEV_DEFAULT 兜底在生产不允许
    throw new Error('[init-mx-db] NODE_ENV=production 必须显式提供 ADMIN_PASSWORD（≥12 位），不带则拒绝初始化');
  }
  return r;
}

function main() {
  const argv = process.argv.slice(2);
  const devFixtures = argv.includes('--dev-fixtures');
  const isProd = process.env.NODE_ENV === 'production';

  // G-93/v1.7：生产环境必须显式带 ≥12 位 ADMIN_PASSWORD——在建任何文件之前检查
  if (isProd) {
    const pw = process.env.ADMIN_PASSWORD || '';
    if (pw.length < 12) {
      console.error('[init-mx-db] FATAL: NODE_ENV=production 必须显式提供 ADMIN_PASSWORD（≥12 位）；目标库未创建、未改动');
      process.exit(1);
    }
    if (devFixtures) {
      console.error('[init-mx-db] FATAL: 生产环境禁止 --dev-fixtures（开发夹具链）');
      process.exit(1);
    }
  }

  const db = init(); // 建库 + 应用 schema.sql（member 表缺失时自动执行）
  console.log('[init-mx-db] DB:', dbPath);

  // ---- 执行 migrations/ 目录下全部 .js（按文件名排序；.sql 不执行）并写迁移台账（L02）----
  // lib/migrate.runAllMigrations：幂等（台账已有且 checksum 一致 → skip），checksum 变化 → 中止。
  // 首次接入的旧库（有效果无台账）按基线模式补账：迁移自身幂等，跑完写台账。
  const { runAllMigrations } = require('../lib/migrate');
  const mig = runAllMigrations(db, { appliedBy: 'init-mx-db', onFile: (name, isNew) => { if (isNew) console.log('[init-mx-db] 迁移:', name); } });
  if (mig.checksumMismatch.length) {
    console.error(`[init-mx-db] FATAL: 已记录迁移的文件内容与台账 checksum 不符（篡改或回填）——中止: ${mig.checksumMismatch.join(', ')}`);
    process.exit(1);
  }
  const applied = mig.applied.length;
  const migFiles = mig.files;
  console.log(`[init-mx-db] 迁移文件数: ${migFiles.length}（本轮 applied=${applied} skipped=${mig.skipped.length}）`);
  if (mig.ledgerRows !== migFiles.length) {
    console.error(`[init-mx-db] FATAL: 台账行数 ${mig.ledgerRows} ≠ 目录文件数 ${migFiles.length}`);
    process.exit(1);
  }

  // ---- 可重复执行：已有盒子则跳过种子链与状态处理 ----
  const boxCount = db.prepare('SELECT count(*) c FROM blind_box WHERE id >= 8001').get().c;
  let ranPrizes = false, ranCampaign = false, ranLegal = false;
  if (boxCount > 0) {
    console.log(`[init-mx-db] 跳过种子链（目标库已有盒子 ${boxCount} 只——可重复执行，不重复写入）`);
  } else {
    // 生产种子链（不含数字码、不产测试账号；生产拒跑由各种子自身的 NODE_ENV 守卫把关，
    // 初始化命令经 MX_SEED_ALLOW_IN_PROD=1 显式放行——它们仍只被本命令调用）
    process.env.MX_SEED_ALLOW_IN_PROD = '1'; // 经初始化命令调用（生产口令已校验），放行种子的生产拒跑守卫
    require('./seed-prizes-mx').main();
    ranPrizes = true;
    require('./seed-campaign-defaults').main();
    ranCampaign = true;
    require('./seed-legal-docs').run(db);
    ranLegal = true;

    // 再跑一遍 021：迁移 021 只给运行当时已存在的在售盒子生成国别价（INSERT OR IGNORE），种子后必须补跑
    require(path.join(__dirname, '../migrations', '021_country_price.js'))(db);
    console.log('[init-mx-db] 迁移: 021_country_price.js（种子后补跑）');

    // 盒子在售状态处理（G-14/v1.10）：种子照旧写在售（021 依赖它），随后
    //  - 生产形态（NODE_ENV=production 或非生产但未带 --dev-fixtures）：全部下架 status=0
    //  - 非生产且带 --dev-fixtures：seed-dev-fixtures 里置回在售
    if (isProd || !devFixtures) {
      const r = db.prepare('UPDATE blind_box SET status = 0 WHERE id >= 8001').run();
      console.log(`[init-mx-db] 生产形态：盒子全部下架 status=0（changed=${r.changes}）——线上无在售盒子是导入估值来源前的合规状态`);
    }
  }

  // ---- 开发夹具链（仅非生产；生产在上方已拒） ----
  let ranFixtures = false;
  if (devFixtures && !isProd) {
    if (boxCount > 0) {
      // 已有盒子（重复执行）：夹具链的置在售与测试账号仍然幂等可跑
      db.prepare('UPDATE blind_box SET status = 1 WHERE id >= 8001').run();
      const mobile = '18800009999';
      const bcrypt = require('bcryptjs');
      const hash = bcrypt.hashSync('test123456', 10);
      const exists = db.prepare('SELECT id FROM member WHERE mobile = ?').get(mobile);
      if (exists) db.prepare('UPDATE member SET password = ?, has_password = 1, status = 1 WHERE id = ?').run(hash, exists.id);
      else db.prepare("INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (?, ?, 1, 0, 0, 0, 0, 0, 0, 1, 'MXN')").run(mobile, hash);
      require('./seed-digital-codes').main();
      ranFixtures = true;
      console.log('[init-mx-db] 开发夹具链（已初始化库上幂等补齐）：盒子在售 + 测试账号 + 假码');
    } else {
      require('./seed-dev-fixtures').main(); // 测试账号 + 假码 + 盒子置回在售
      ranFixtures = true;
    }
  }

  // ---- 管理员与权限组 ----
  const adminPwd = applyAdminPasswordGuarded(db);
  console.log('[init-mx-db] 管理员 admin:', adminPwd.action, '—', adminPwd.note);
  const grp = db.prepare('SELECT * FROM auth_group WHERE id = 1').get();
  if (!grp) {
    db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'Superadministrador MX', '[\"*\"]', 1)").run();
    console.log('[init-mx-db] grupo de permisos 1 creado (Superadministrador MX, todos los permisos)');
  } else if (grp.status !== 1) {
    db.prepare('UPDATE auth_group SET status = 1 WHERE id = 1').run();
    console.log('[init-mx-db] 权限组 1 已启用');
  }

  // ---- 自检 ----
  const tables = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
  const checks = {
    prize_cash: !!db.prepare('PRAGMA table_info(member)').all().find((c) => c.name === 'prize_cash'),
    mxpay_order: !!db.prepare("SELECT name FROM sqlite_master WHERE name='mxpay_order'").get(),
    cashout: !!db.prepare("SELECT name FROM sqlite_master WHERE name='cashout'").get(),
    digital_code: !!db.prepare("SELECT name FROM sqlite_master WHERE name='digital_code'").get(),
    provider_txn_unique: !!db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='sqlite_autoindex_mxpay_order_2'").get(),
  };
  console.log('[init-mx-db] tables:', tables, JSON.stringify(checks));
  if (!Object.values(checks).every(Boolean)) {
    console.error('[init-mx-db] 校验失败');
    process.exit(1);
  }

  // ---- 收尾打印 ----
  const cp = db.prepare('SELECT count(*) c FROM country_price').get().c;
  const onSale = db.prepare('SELECT count(*) c FROM blind_box WHERE id >= 8001 AND status = 1').get().c;
  const memberCount = db.prepare('SELECT count(*) c FROM member').get().c;
  const digitalCount = db.prepare("SELECT count(*) c FROM digital_code").get().c;
  console.log(`[init-mx-db] 汇总: 迁移=${applied}/${migFiles.length} country_price=${cp} 在售盒子=${onSale} 种子链(奖品/活动/文档)=${ranPrizes}/${ranCampaign}/${ranLegal} 开发夹具链=${ranFixtures} member=${memberCount} digital_code=${digitalCount}`);
  console.log('[init-mx-db] OK');
}

if (require.main === module) main();
module.exports = { main };

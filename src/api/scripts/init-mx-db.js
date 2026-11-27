/**
 * 初始化 MX 独立库（任务卡 J02；N54 将重写为全新库一条命令）
 *
 * 1. schema.sql 全量建表（复用 lib/db.js init 逻辑）
 * 2. 跑 003_mx_funds_prizes.js 迁移（幂等）
 * 3. 最小启动数据：超级管理员 admin（bcrypt，登录走 /admin/login）
 *
 * 用法：MX_DB_PATH=<库路径> node scripts/init-mx-db.js
 */
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出

const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { getDB, init, dbPath } = require('../lib/db');

function main() {
  const db = init(); // 建库 + 应用 schema.sql（member 表缺失时自动执行）
  console.log('[init-mx-db] DB:', dbPath);

  const run003 = require('../migrations/003_mx_funds_prizes');
  const applied = run003(db);
  console.log('[init-mx-db] 003 迁移:', applied.length ? applied.join(', ') : '已应用过');

  const run004 = require('../migrations/004_mx_track_agency_campaign');
  const r004 = run004(db);
  console.log('[init-mx-db] 004 迁移:', JSON.stringify(r004));

  const run005 = require('../migrations/005_mx_blind_box_goods_meta');
  const r005 = run005(db);
  console.log('[init-mx-db] 005 迁移:', JSON.stringify(r005));

  const run006 = require('../migrations/006_mx_balance_mx');
  const r006 = run006(db);
  console.log('[init-mx-db] 006 迁移:', JSON.stringify(r006));

  const run007 = require('../migrations/007_mx_kyc');
  const r007 = run007(db);
  console.log('[init-mx-db] 007 迁移:', JSON.stringify(r007));

  const run008 = require('../migrations/008_mx_shipping');
  const r008 = run008(db);
  console.log('[init-mx-db] 008 迁移:', JSON.stringify(r008));

  const run009 = require('../migrations/009_mx_battle');
  const r009 = run009(db);
  console.log('[init-mx-db] 009 迁移:', JSON.stringify(r009));

  const run010 = require('../migrations/010_mx_upgrade');
  const r010 = run010(db);
  console.log('[init-mx-db] 010 迁移:', JSON.stringify(r010));

  const run013 = require('../migrations/013_mx_box_run');
  const r013 = run013(db);
  console.log('[init-mx-db] 013 迁移:', JSON.stringify(r013));

  const run015 = require('../migrations/015_mx_br');
  const r015 = run015(db);
  console.log('[init-mx-db] 015 迁移:', JSON.stringify(r015));

  const run016 = require('../migrations/016_mx_cashout_boost');
  const r016 = run016(db);
  console.log('[init-mx-db] 016 迁移:', JSON.stringify(r016));

  // 最小启动数据：超级管理员（密码仅存 bcrypt 哈希）
  // I01：口令策略抽至 scripts/lib/admin-password.js（env 解析+创建/重置决策，可测）
  const adminPwd = require('./lib/admin-password').applyAdminPassword(db, 'admin');
  console.log('[init-mx-db] 管理员 admin:', adminPwd.action, '—', adminPwd.note);
  // 权限组（adminAuth 实时校验 auth_group.status；空库下必须存在启用组）
  const grp = db.prepare('SELECT * FROM auth_group WHERE id = 1').get();
  if (!grp) {
    db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'Superadministrador MX', '[\"*\"]', 1)").run();
    console.log('[init-mx-db] grupo de permisos 1 creado (Superadministrador MX, todos los permisos)');
  } else if (grp.status !== 1) {
    db.prepare('UPDATE auth_group SET status = 1 WHERE id = 1').run();
    console.log('[init-mx-db] 权限组 1 已启用');
  }

  const tables = db
    .prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'")
    .get().c;
  const checks = {
    prize_cash: !!db.prepare('PRAGMA table_info(member)').all().find((c) => c.name === 'prize_cash'),
    mxpay_order: !!db.prepare("SELECT name FROM sqlite_master WHERE name='mxpay_order'").get(),
    cashout: !!db.prepare("SELECT name FROM sqlite_master WHERE name='cashout'").get(),
    digital_code: !!db.prepare("SELECT name FROM sqlite_master WHERE name='digital_code'").get(),
    provider_txn_unique: !!db
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='sqlite_autoindex_mxpay_order_2'")
      .get(),
  };
  console.log('[init-mx-db] tables:', tables, JSON.stringify(checks));
  if (!Object.values(checks).every(Boolean)) {
    console.error('[init-mx-db] 校验失败');
    process.exit(1);
  }
  console.log('[init-mx-db] OK');
}

main();

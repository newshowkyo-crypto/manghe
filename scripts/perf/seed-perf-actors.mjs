#!/usr/bin/env node
/**
 * seed-perf-actors.mjs — 压测合成账号：种子（seed）+ 令牌铸造（mint）
 *
 * 零新增依赖：better-sqlite3 / bcryptjs / jsonwebtoken 复用仓库 src/api/node_modules 既有安装。
 * 安全：
 *  - 会员随机口令只存 bcrypt 哈希，明文即刻丢弃；balance=0（杜绝任何误扣款路径）。
 *  - mint 模式直接用 JWT_SECRET 离线铸造 token（等价 src/api/middleware/auth.js 的校验形状），
 *    不经过登录接口；token 只打印到 stdout，供 shell 变量捕获，绝不写文件。
 *
 * 用法：
 *   node scripts/perf/seed-perf-actors.mjs seed --db <db副本绝对路径> --count 420
 *   SECRET=<JWT_SECRET> node scripts/perf/seed-perf-actors.mjs mint --db <db副本> --members 100 --admin
 */
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 复用 src/api 的既有依赖（不新增任何依赖）
const require = createRequire(path.join(__dirname, '..', '..', 'src', 'api', 'package.json'));
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--db') out.db = argv[++i];
    else if (argv[i] === '--count') out.count = Number(argv[++i]);
    else if (argv[i] === '--members') out.members = Number(argv[++i]);
    else if (argv[i] === '--admin') out.admin = true;
  }
  return out;
}

function hmacFingerprint(kind, record, secret) {
  // 与 src/api/lib/session-state.js fingerprint 完全一致
  return crypto.createHmac('sha256', secret)
    .update(`${kind}:${record.id}:${record.password || ''}:${record.session_version || 0}`)
    .digest('hex');
}

const mode = process.argv[2];
const args = parseArgs(process.argv.slice(3));

if (mode === 'seed') {
  if (!args.db) { console.error('need --db'); process.exit(2); }
  const count = args.count || 420;
  const db = new Database(args.db);
  const tag = 'perf' + Date.now().toString(36);
  const pwdPlaceholder = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10); // 明文即刻丢弃
  let inserted = 0;
  const tx = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      let mobile;
      do { mobile = '9' + String(crypto.randomInt(100000000, 999999999)); }
      while (db.prepare('SELECT id FROM member WHERE mobile = ?').get(mobile));
      db.prepare(`INSERT INTO member(mobile,email,username,password,nickname,balance,freeze_balance,integral,status,currency_code,country_code,has_password)
                  VALUES(?,?,?,?,?,?,?,?,1,'MXN','MX',0)`)
        .run(mobile, `${tag}.${i}@perf.invalid`, `${tag}_${i}`, pwdPlaceholder, `Perf ${tag} ${i}`, 0, 0, 0);
      inserted++;
    }
  });
  tx.immediate();
  const first = db.prepare('SELECT MIN(id) a, MAX(id) b FROM member WHERE email LIKE ?').get(`${tag}.%`);
  db.close();
  // 只输出统计，不含任何口令/哈希
  console.log(JSON.stringify({ ok: true, inserted, tag, member_id_first: first.a, member_id_last: first.b, balance_policy: 'balance=0' }));
} else if (mode === 'mint') {
  if (!args.db) { console.error('need --db'); process.exit(2); }
  const secret = process.env.SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 16) { console.error('need SECRET/JWT_SECRET env (>=16 chars)'); process.exit(2); }
  const db = new Database(args.db, { readonly: true });
  const out = { member_tokens: [], admin_token: null };
  if (args.members) {
    const rows = db.prepare('SELECT id, password FROM member WHERE status = 1 ORDER BY id LIMIT ?').all(args.members);
    for (const m of rows) {
      const authState = hmacFingerprint('member', m, secret);
      out.member_tokens.push(jwt.sign({ id: m.id, mobile: null, role: 'member', auth_state: authState }, secret, { expiresIn: '2h' }));
    }
    out.member_count = rows.length;
  }
  if (args.admin) {
    const a = db.prepare("SELECT * FROM admin WHERE username = 'admin' AND status = 1").get();
    if (a) {
      const authState = hmacFingerprint('admin', a, secret);
      out.admin_token = jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: authState }, secret, { expiresIn: '2h' });
      out.admin_role = 'superadmin';
    }
  }
  db.close();
  // token 只到 stdout（管道捕获），不落任何盘
  console.log(JSON.stringify(out));
} else {
  console.error('usage: seed-perf-actors.mjs seed|mint ...');
  process.exit(2);
}

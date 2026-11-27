// N52（G-83/G-90）：库路径治理静态扫描——scripts/ 全目录（.js/.cjs）与 migrations/ 通用。
// 三条规则：(a) 不出现 blindbox-mx.db 字样（注释也算）；
// (b) 没有 MX_DB_PATH|| / DB_PATH|| 后接库文件名的回落（字面量 / path.join / path.resolve 都算）；
// (c) 自己 new Database(…) 打开库文件的，打开之前必须有显式库路径检查
//     （经 lib/db 的 getDB() 或 lib/test-config 的 getDbPath(true)/getWriteContext 取库的由公共模块保证）。
// 扫描函数可传入目录：真实仓库与临时夹具目录共用同一份实现（双向自测见 (b) 组用例）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const REPO = path.resolve(__dirname, '..', '..', '..');
const API = path.resolve(__dirname, '..');
const SCRIPTS = path.join(API, 'scripts');
const MIGRATIONS = path.join(API, 'migrations');

// ─────────────────── 扫描实现（可传入目录） ───────────────────
function stripComments(src) {
  let out = '', i = 0, n = src.length, state = null;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (state === null) {
      if (c === '/' && d === '/') { state = 'line'; i += 2; continue; }
      if (c === '/' && d === '*') { state = 'block'; i += 2; continue; }
      if (c === '"' || c === "'" || c === '`') { state = c; out += c; i++; continue; }
      out += c; i++; continue;
    }
    if (state === 'line') { if (c === '\n') { state = null; out += '\n'; } i++; continue; }
    if (state === 'block') { if (c === '*' && d === '/') { state = null; i += 2; continue; } i++; continue; }
    // string
    if (c === '\\') { out += c + (d || ''); i += 2; continue; }
    if (c === state) state = null;
    out += c; i++;
  }
  return out;
}

/** 判断一个文件「取库路径」的类别与依据 */
function classifyFile(rel, src) {
  const noComments = stripComments(src);
  const lines = src.split('\n');
  const rawHasBlindbox = /blindbox-mx\.db/.test(src); // 注释也算（规则 a）
  const codeHasBlindbox = /blindbox-mx\.db/.test(noComments);
  // 规则 b：回落（注释剥离后再看；同一行经字面量/join/resolve 接库文件名都算）
  const fallback = /(?:MX_DB_PATH|DB_PATH)\s*\|\|\s*(?:['"`][^'"`]*\.db|path\.(?:join|resolve)\s*\([^)]*\.db)/.test(noComments);
  // 取库方式
  const viaGetDB = /require\((['"`])[^\1]*lib\/db\1\)/.test(noComments) && /getDB\s*\(/.test(noComments);
  const viaTestConfig = (/lib\/test-config/.test(noComments) && (/getDbPath\s*\(\s*true/.test(noComments) || /getWriteContext\s*\(/.test(noComments)))
    || (/lib\/test-db/.test(noComments) && /createTestDb|getTestDbPath|TEST_DB_PATH/.test(noComments)) // 隔离生成器：路径由生成器产出，不落库目录
    || (/lib\/r15-fixture-guard/.test(noComments) && /resolveFixtureContext/.test(noComments)); // R15 夹具上下文：R15_DB_PATH 显式指定
  // 自己打开库：new Database(<非 :memory: 的表达式>)；用例模块（module.exports = async ({...})=>，
  // 由 harness 注入库句柄、没有直接入口）不算——它们没有任何模块级开库。
  const isCaseModule = /module\.exports\s*=\s*(async\s*)?(\(|function)/.test(noComments) && !/require\.main/.test(noComments);
  const codeNoMem = noComments.replace(/new\s+Database\s*\(\s*['"`]:memory:['"`]\s*[,)]/g, 'new Database(SKIPPED)');
  const opensSelf = !isCaseModule && /new\s+Database\s*\(/.test(codeNoMem) && /new\s+Database\s*\(\s*(?!SKIPPED)/.test(codeNoMem);
  const opensFile = opensSelf;
  // 显式路径检查：在「new Database(」第一次出现（按行）之前存在「未指定 … MX_DB_PATH / DB_PATH」或 require-db-path 或 getDbPath(true) 或 :? 用法
  let dbLine = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = stripComments(lines[i]);
    if (/new\s+Database\s*\(/.test(l) && !/:\s*memory:/.test(l)) { dbLine = i; break; }
  }
  let checkLine = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = stripComments(lines[i]);
    if (/require-db-path|未指定\s*(DB_PATH|MX_DB_PATH\/MX_DB_PATH|DB_PATH\/MX_DB_PATH)|未指定.*(MX_DB_PATH|DB_PATH)|\|\| *\(?\(\) *=>|MX_DB_PATH:\?|DB_PATH:\?/.test(l)) { checkLine = i; break; }
  }
  return { rel, rawHasBlindbox, codeHasBlindbox, fallback, viaGetDB, viaTestConfig, opensSelf, opensFile, dbLine, checkLine };
}

/** 对目录做全量扫描；返回违规清单与三类归类清单 */
function scanDir(dir, { onlyJs = false } = {}) {
  const violations = [];
  const classified = { direct: [], viaCommon: [], noDb: [] };
  const files = fs.readdirSync(dir).filter((f) => (f.endsWith('.js') || f.endsWith('.cjs'))).sort();
  for (const f of files) {
    const p = path.join(dir, f);
    let src;
    try { src = fs.readFileSync(p, 'utf8'); } catch { continue; }
    const rel = path.basename(dir) + '/' + f;
    const c = classifyFile(rel, src);
    if (c.rawHasBlindbox) violations.push({ file: rel, rule: 'a', why: '出现 blindbox-mx.db 字样' });
    if (c.fallback) violations.push({ file: rel, rule: 'b', why: 'MX_DB_PATH/DB_PATH 后接库文件名的回落' });
    if (c.opensFile && !c.viaGetDB && !c.viaTestConfig) {
      // 自己打开库：检查必须在 new Database 之前（同一文件内更早的行），否则违规
      const noComments = stripComments(src);
      const idxOpen = noComments.indexOf('new Database(');
      const head = noComments.slice(0, idxOpen);
      const guarded = /require-db-path/.test(head)
        || /未指定[^]*?(DB_PATH|MX_DB_PATH)/.test(head)
        || /process\.exit\(1\)[^]*?new Database\(/.test(head) === false && /process\.exit\(1\)/.test(head)
        || /process\.exitCode = 1/.test(head) && /未指定/.test(head)
        || /MX_DB_PATH:\?|DB_PATH:\?/.test(head)
        || /getDbPath\s*\(\s*true\s*\)/.test(head);
      // 也接受「检查语句位于 new Database 之前的任意位置」（三行 if 块以 process.exit(1) 结尾）
      const beforeOpen = noComments.slice(0, idxOpen);
      const guardOk = guarded || (/未指定/.test(beforeOpen) && /process\.exit\(1\)|process\.exitCode = 1|raise SystemExit/.test(beforeOpen));
      if (!guardOk) violations.push({ file: rel, rule: 'c', why: '自己打开库但显式检查不在 new Database 之前' });
      classified.direct.push(rel + '（打开库，检查在前=' + guardOk + '）');
    } else if (c.viaGetDB || c.viaTestConfig) {
      classified.viaCommon.push(rel + '（经公共模块取库）');
    } else {
      classified.noDb.push(rel + '（不连库：无 lib/db、无 better-sqlite3 的文件打开）');
    }
  }
  return { violations, classified };
}

// ─────────────────── (a) 真实仓库 ───────────────────
test('N52 (a) 真实仓库 scripts+lib/db-guard+migrations 扫描：命中 0', () => {
  const s = scanDir(SCRIPTS);
  const m = scanDir(MIGRATIONS);
  const all = s.violations.concat(m.violations);
  for (const v of all) console.error(`  违规[${v.rule}] ${v.file}: ${v.why}`);
  assert.strictEqual(all.length, 0, `静态扫描命中 ${all.length}（规则 a/b/c，详见 stderr）`);
  // 三类清单（诊断行）
  console.log(`  scripts/ 会连库且检查在前: ${s.classified.direct.length}`);
  console.log(`  scripts/ 经公共模块取库: ${s.classified.viaCommon.length}`);
  console.log(`  scripts/ 不连库: ${s.classified.noDb.length}`);
  console.log(`  migrations/ 会连库且检查在前: ${m.classified.direct.length}`);
  console.log(`  migrations/ 经公共模块取库: ${m.classified.viaCommon.length}`);
  assert.ok(s.classified.direct.length + s.classified.viaCommon.length > 50, 'scripts 会连库文件数合理');
  assert.strictEqual(m.classified.noDb.length, 0, '迁移目录没有「不连库」的 .js（全部是迁移）');
});

// ─────────────────── (b) 双向自测（临时夹具） ───────────────────
test('N52 (b) 双向自测：四种坏形态被报出、两种好形态不报', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n52-scan-'));
  const write = (name, body) => fs.writeFileSync(path.join(tmp, name), body);
  write('bad-default-blindbox.js', "process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';\nconst db = require('../lib/db').getDB();\n");
  write('bad-fallback-join.js', "const dbPath = process.env.DB_PATH || path.join(__dirname, 'x', 'runtime.db');\nconst db = new Database(dbPath);\n");
  write('bad-open-before-check.js', "const Database = require('better-sqlite3');\nconst db = new Database('E:/somewhere/real.db');\nif (!process.env.DB_PATH) process.exit(1);\n");
  write('bad-migration-default.js', "function runMigration(db){return []}\nmodule.exports = runMigration;\nif (require.main === module) {\n  const dbPath = process.env.MX_DB_PATH || path.resolve(__dirname, '../../../database/blindbox-mx.db');\n  const db = new Database(dbPath);\n}\n");
  write('good-via-getdb.js', "const { getDB } = require('../lib/db');\ngetDB().prepare('SELECT 1').get();\n");
  write('good-guard-first.js', "if (!process.env.DB_PATH) { console.error('未指定 DB_PATH：拒绝运行（G-90）'); process.exit(1); }\nconst db = new Database(process.env.DB_PATH);\n");
  write('comment-mentions.js', "// 旧缺省值曾指向 blindbox-mx.db\nconst x = 1;\n");

  const r = scanDir(tmp);
  const base = (f) => f.split('/')[1] || f;
  const files = (rule) => r.violations.filter((v) => v.rule === rule).map((v) => base(v.file));
  assert.ok(files('a').includes('comment-mentions.js'), '注释里的 blindbox-mx.db 也要报（规则 a）');
  assert.ok(files('a').includes('bad-default-blindbox.js'), '带 blindbox-mx.db 默认值的脚本被报出');
  assert.ok(files('a').includes('bad-migration-default.js'), '直接运行块里自带缺省值的迁移被报出');
  assert.ok(files('b').includes('bad-fallback-join.js'), 'DB_PATH||path.join(…) 接库文件名的回落被报出');
  assert.ok(files('c').includes('bad-open-before-check.js'), '自己 new Database 而检查在后的被报出');
  assert.ok(!r.violations.some((v) => base(v.file) === 'good-via-getdb.js'), '经 getDB() 取库的迁移不报');
  assert.ok(!r.violations.some((v) => base(v.file) === 'good-guard-first.js'), '守卫在前且无回落的脚本不报');
  console.log('  夹具违规: ' + r.violations.map((v) => `[${v.rule}] ${base(v.file)}`).join('; '));
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ─────────────────── (c) lib/db.js 取库逻辑（可传入环境变量） ───────────────────
test('N52 (c) resolveDbPathFromEnv：两个变量都没有 → 抛含 MX_DB_PATH 的错误；只给一个 → 返回所给路径', () => {
  // lib/db 在模块加载时按 process.env 求值 dbPath——先保证 require 本身可成功
  process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n52-probe.db');
  const { resolveDbPathFromEnv } = require('../lib/db');
  // 都没有
  let threw = null;
  try { resolveDbPathFromEnv({}); } catch (e) { threw = e; }
  assert.ok(threw, '两个变量都没有 → 抛错');
  assert.ok(/MX_DB_PATH/.test(threw.message), '错误消息含 MX_DB_PATH 字样');
  assert.strictEqual(threw.code, 'ERR_NO_DB_PATH');
  // 只给 MX_DB_PATH
  const p1 = resolveDbPathFromEnv({ MX_DB_PATH: 'E:/somewhere/a.db' });
  assert.strictEqual(p1, 'E:/somewhere/a.db');
  // 只给 DB_PATH（相对路径按项目根解析）
  const p2 = resolveDbPathFromEnv({ DB_PATH: 'database/x.db' });
  assert.ok(path.isAbsolute(p2) && p2.endsWith('database' + path.sep + 'x.db'), 'DB_PATH 相对路径按项目根解析: ' + p2);
  console.log('  都没有 → ERR_NO_DB_PATH；MX_DB_PATH 直取；DB_PATH 相对 → 项目根');
});

// LOOP-K N27（G-61）：后端运行时代码中文字符串扫描器。
// 范围：routes/ lib/ services/ middleware/ config/ 与启动文件 index.js（v1.8 收窄）。
// 判定：字符串字面量（单引、双引、模板，含转义与 ${} 嵌套）里出现汉字或中文标点即命中；
//       注释不算；console.* / logger.* / log.* 调用里的字符串参数不算（含多行与模板参数）。
// 词法：行注释、块注释、字符串（转义引号）、模板字符串（跨行、${} 内嵌字符串与模板）、
//       正则字面量（/['"]/、/\/\// 里的引号与斜杠不把状态带偏）、除法不误判为正则。
// 用法：
//   node scripts/scan-user-msg.js                 直接运行，打印清单与 hits: N，N 非 0 退出码 1
//   node scripts/scan-user-msg.js --root <目录>   把该目录当作 src/api 根来扫（反向验证用）
//   node scripts/scan-user-msg.js --structure-only <提交号>
//       对范围内每个文件比较当前版本与 git show <提交号>:<路径> 的「抹掉字符串内容与注释后的语法树」，
//       打印有差异的文件；有差异退出码 1（证明只改了字符串内容）。
const fs = require('fs');
const path = require('path');

const RUNTIME_DIRS = ['routes', 'lib', 'services', 'middleware', 'config'];
const SKIP_DIRS = new Set(['scripts', 'migrations', 'tests', 'uploads', 'node_modules']);
const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF]/;
const CJK_PUNCT = /[\u3000-\u303F\uFF00-\uFFEF]/;

function hasTarget(ch) { return HAN.test(ch) || CJK_PUNCT.test(ch); }

// ───────── 词法扫描 ─────────
// 返回 [{ line, col, text }]（text 为命中行Trim后的片段）
function scanSource(src) {
  const hits = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  // 正则/除法判定所需的「上一个有意义 token」
  let prev = '';            // 'ident' | 'number' | 'string' | 'regex' | ')' | ']' | '}' | '>'(=>) | 其它单字符
  let prevIdent = '';       // 最近标识符文本（关键词判定用）
  const KEYWORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
  // 括号栈：记录每层 ( 是否属于 console/logger/log 调用（其内字符串豁免）
  const parenStack = [];
  let pendingExemptCall = false; // 标识符 console/logger/log(+.method) 之后遇到 ( 时置 true

  const pushHit = (text) => {
    const t = String(text).trim();
    if (t.length > 120) hits.push({ line, col: 1, text: t.slice(0, 117) + '...' });
    else hits.push({ line, col: 1, text: t });
  };

  const exemptNow = () => parenStack.length > 0 && parenStack[parenStack.length - 1].exempt;

  function readString(quote) {
    let buf = '';
    let hit = false;
    i++; // 跳过开头引号
    while (i < n) {
      const c = src[i];
      if (c === '\\') { buf += src[i + 1] || ''; i += 2; continue; }
      if (c === quote) { i++; break; }
      if (c === '\n') { line++; buf += c; i++; continue; } // 普通字符串里换行非法，但按容错继续
      if (!hit && hasTarget(c)) hit = true;
      buf += c;
      i++;
    }
    prev = 'string';
    if (hit && !exemptNow()) pushHit(buf);
  }

  function readRegex() {
    i++; // 跳过 /
    let inClass = false;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '\n') { line++; i++; continue; } // 正则里换行非法，容错
      if (c === '[') { inClass = true; i++; continue; }
      if (c === ']') { inClass = false; i++; continue; }
      if (c === '/' && !inClass) { i++; break; }
      i++;
    }
    while (i < n && /[a-z]/.test(src[i])) i++; // flags
    prev = 'regex';
  }

  // 模板字符串：跨行、${} 内可再嵌字符串与模板
  function readTemplate() {
    let buf = '';
    let hit = false;
    i++; // 跳过 `
    while (i < n) {
      const c = src[i];
      if (c === '\\') { buf += src[i + 1] || ''; i += 2; continue; }
      if (c === '`') { i++; break; }
      if (c === '\n') { line++; buf += c; i++; continue; }
      if (c === '$' && src[i + 1] === '{') {
        // 进入内嵌表达式：以普通模式扫描到与之配对的 }
        // 内层维护独立 prev 状态（不复用外层），否则 / 的正则判定会带偏并把后面的代码当正则吞掉
        i += 2;
        let depth = 1;
        let prevInner = 'op';
        let identInner = '';
        const KEYW = KEYWORDS_BEFORE_REGEX;
        const regexAllowedInner = () => {
          if (prevInner === 'ident') return KEYW.has(identInner);
          if (prevInner === 'number' || prevInner === 'string' || prevInner === 'regex') return false;
          if (prevInner === ')' || prevInner === ']') return false;
          return true;
        };
        while (i < n && depth > 0) {
          const e = src[i];
          if (e === '\\') { i += 2; prevInner = 'ident'; continue; }
          if (e === '\n') { line++; i++; prevInner = 'op'; continue; }
          if (e === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; prevInner = 'op'; continue; }
          if (e === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; prevInner = 'op'; continue; }
          if (e === '"' || e === "'") {
            i++;
            while (i < n) { const s = src[i]; if (s === '\\') { i += 2; continue; } if (s === e) { i++; break; } if (s === '\n') line++; if (!hit && hasTarget(s)) hit = true; i++; }
            prevInner = 'string';
            continue;
          }
          if (e === '`') {
            i++;
            // 嵌套模板（含再次嵌套的 ${}）
            let td = 0;
            while (i < n) {
              const t2 = src[i];
              if (t2 === '\\') { i += 2; continue; }
              if (t2 === '\n') { line++; i++; continue; }
              if (t2 === '$' && src[i + 1] === '{') { td++; i += 2; continue; }
              if (t2 === '}' && td > 0) { td--; i++; continue; }
              if (t2 === '`' && td === 0) { i++; break; }
              if (!hit && hasTarget(t2)) hit = true;
              i++;
            }
            prevInner = 'string';
            continue;
          }
          if (e === '/') { if (regexAllowedInner()) { readRegex(); prevInner = 'regex'; } else { i++; prevInner = 'op'; } continue; }
          if (/[A-Za-z_$]/.test(e)) {
            let name = '';
            while (i < n && /[A-Za-z0-9_$]/.test(src[i])) { name += src[i]; i++; }
            prevInner = 'ident'; identInner = name;
            continue;
          }
          if (/[0-9]/.test(e)) { while (i < n && /[0-9a-fA-FxXoObB._]/.test(src[i])) i++; prevInner = 'number'; continue; }
          if (e === '{') { depth++; i++; prevInner = 'op'; continue; }
          if (e === '}') { depth--; i++; prevInner = '}'; continue; }
          if (e === ')') { i++; prevInner = ')'; continue; }
          if (e === ']') { i++; prevInner = ']'; continue; }
          if (e === '(') { i++; prevInner = 'op'; continue; }
          if (e === ' ' || e === '\t' || e === '\r') { i++; continue; } // 空白不重置 prevInner
          if (!hit && hasTarget(e)) hit = true;
          i++;
          prevInner = 'op';
        }
        continue;
      }
      if (!hit && hasTarget(c)) hit = true;
      buf += c;
      i++;
    }
    prev = 'string';
    if (hit && !exemptNow()) pushHit(buf);
  }

  function regexAllowed() {
    if (prev === '') return true;
    if (prev === 'ident') return KEYWORDS_BEFORE_REGEX.has(prevIdent);
    if (prev === 'number' || prev === 'string' || prev === 'regex') return false;
    if (prev === ')' || prev === ']') return false;
    if (prev === '}') return true;
    return true; // 运算符、(,=:[!&|?{;:> 等
  }

  function readIdentifier() {
    let name = '';
    while (i < n && /[A-Za-z0-9_$]/.test(src[i])) { name += src[i]; i++; }
    prev = 'ident'; prevIdent = name;
    // 日志豁免：console / logger / log 开头（log.(*) 与 log( 两种形态）
    if (name === 'console' || name === 'logger' || name === 'log') {
      let j = i;
      while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
      if (src[j] === '(') { pendingExemptCall = true; return; }
      if (src[j] === '.') {
        let k = j + 1;
        while (k < n && /[A-Za-z0-9_$]/.test(src[k])) k++;
        while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
        if (src[k] === '(') { pendingExemptCall = true; return; }
        // log.xxx 链式（如 log.error.warn）不再向前追：非调用则按普通标识符
      }
    }
  }

  while (i < n) {
    const ch = src[i];
    if (ch === '\n') { line++; i++; prev = ''; pendingExemptCall = false; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") { readString(ch); continue; }
    if (ch === '`') { readTemplate(); continue; }
    if (ch === '/') {
      if (regexAllowed()) readRegex();
      else { i++; prev = 'op'; }
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) { readIdentifier(); continue; }
    if (/[0-9]/.test(ch)) { while (i < n && /[0-9a-fA-FxXoObB._]/.test(src[i])) i++; prev = 'number'; continue; }
    if (ch === '(') { parenStack.push({ exempt: pendingExemptCall }); pendingExemptCall = false; i++; prev = 'op'; continue; }
    if (ch === ')') { if (parenStack.length) parenStack.pop(); i++; prev = ')'; continue; }
    if (ch === '=') { if (src[i + 1] === '>') { prev = 'op'; i += 2; continue; } i++; prev = 'op'; continue; }
    i++;
    prev = 'op';
  }
  return hits;
}

// ───────── 范围收集 ─────────
function listRuntimeFiles(root) {
  const files = [];
  for (const dir of RUNTIME_DIRS) {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) continue;
    (function walk(p) {
      for (const name of fs.readdirSync(p)) {
        const full = path.join(p, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) walk(full);
        else if (name.endsWith('.js')) files.push(full);
      }
    })(base);
  }
  const idx = path.join(root, 'index.js');
  if (fs.existsSync(idx)) files.push(idx);
  return files;
}

// 操作台豁免：这些文件的中文只到达管理员控制台/运维终端（启动自检 reason、非生产提示行），
// 不进入任何用户可见响应——与 console/log 豁免同理（N55 审查裁决；user-msg-scan.test 同步断言）
const OPS_CONSOLE_FILES = new Set(['lib/prod-startup-check.js']);

function scanApi(root) {
  const out = [];
  for (const file of listRuntimeFiles(root)) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    if (OPS_CONSOLE_FILES.has(rel)) continue;
    const src = fs.readFileSync(file, 'utf8');
    const hits = scanSource(src);
    if (hits.length) out.push({ file: path.relative(root, file).replace(/\\/g, '/'), hits });
  }
  return out;
}

// ───────── structure-only ─────────
// 抹掉字符串内容与注释后比较语法树：用 Babel 解析（解析器从 H5 的 node_modules 取），
// 序列化时丢弃位置信息、注释与字符串值；标识符、结构、数值、正则 pattern 保留。
function shapeOf(src) {
  const load = (m) => require(require.resolve(m, { paths: [path.join(__dirname, '..', '..', 'h5')] }));
  const babelParse = load('@babel/parser').parse;
  let ast;
  try {
    ast = babelParse(src, { sourceType: 'unambiguous', plugins: ['jsx'], errorRecovery: false });
  } catch (e) {
    return { error: 'parse: ' + e.message };
  }
  // 顶层 comments/tokens 数组含注释原文与位置——不属于结构，整块丢弃；行尾差异归一
  delete ast.comments;
  delete ast.tokens;
  delete ast.errors;
  return JSON.stringify(ast, (key, value) => {
    if (key === 'start' || key === 'end' || key === 'loc' || key === 'extra' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') return undefined;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (value.type === 'StringLiteral' || value.type === 'DirectiveLiteral') return { type: value.type };
      if (value.type === 'TemplateElement') return { type: value.type };
    }
    return value;
  });
}

function structureOnly(root, commit) {
  const repo = path.join(__dirname, '..', '..', '..');
  const { execFileSync } = require('child_process');
  const diffs = [];
  const files = listRuntimeFiles(root);
  for (const file of files) {
    const rel = path.relative(repo, file).replace(/\\/g, '/');
    let oldSrc;
    try {
      oldSrc = execFileSync('git', ['-C', repo, 'show', `${commit}:${rel}`], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    } catch (e) {
      diffs.push({ file: rel, reason: 'git show 失败：' + e.message.slice(0, 80) });
      continue;
    }
    const curSrc = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    oldSrc = oldSrc.replace(/\r\n/g, '\n');
    const a = shapeOf(curSrc);
    const b = shapeOf(oldSrc);
    if (a !== b) diffs.push({ file: rel, reason: 'structure differs' });
  }
  return { total: files.length, diffs };
}

// ───────── CLI ─────────
function main() {
  const args = process.argv.slice(2);
  let root = path.join(__dirname, '..');
  let structureCommit = null;
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '--root') { root = path.resolve(args[++k]); }
    else if (args[k] === '--structure-only') { structureCommit = args[++k]; }
  }
  if (structureCommit) {
    const r = structureOnly(root, structureCommit);
    for (const d of r.diffs) console.log(`DIFF ${d.file} — ${d.reason}`);
    console.log(`scanned: ${r.total} files, structure-diff: ${r.diffs.length}`);
    process.exitCode = r.diffs.length ? 1 : 0;
    return;
  }
  const results = scanApi(root);
  let total = 0;
  for (const r of results) {
    for (const h of r.hits) {
      total++;
      console.log(`${r.file}:${h.line}: ${h.text}`);
    }
  }
  console.log(`hits: ${total}`);
  process.exitCode = total ? 1 : 0;
}

module.exports = { scanSource, scanApi, listRuntimeFiles };
if (require.main === module) main();

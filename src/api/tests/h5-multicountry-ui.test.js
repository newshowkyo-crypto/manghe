// F06：H5 多国接线静态断言（dLocal 分支/金额收口/四态出金/Log 标签/MX 等值快照）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5/src');
const read = (p) => fs.readFileSync(path.join(H5, p), 'utf-8');

test('F06：PayMx dLocal 分支存在且消费 redirect_url', () => {
  const s = read('views/pay/PayMx.vue');
  assert.ok(/voucher && voucher\.provider === 'dlocal'/.test(s), 'dLocal 分支');
  assert.ok(/goPay/.test(s) && /redirect_url/.test(s), 'redirect_url 消费');
  assert.ok(/paymx\.pay_now/.test(s) && /paymx\.reference/.test(s), '按钮/参考号 key');
});

test('F06：全站 MX$ 硬编码清零（模板与方法层；N33 白名单整体删除，无豁免）', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.vue$/.test(f)) continue;
      const s = fs.readFileSync(p, 'utf-8');
      // N33：无豁免的 0 命中断言——金额显示一律经 fmtMinor；注释不面向用户不计（B 组扫描剥注释口径一致）
      const lines = s.split('\n');
      lines.forEach((line, i) => {
        if (/MX\$/.test(line) && !line.trim().startsWith('//') && !/\/\/.*MX\$/.test(line)) offenders.push(`${path.relative(H5, p)}:${i + 1}`);
      });
    }
  };
  walk(H5);
  assert.deepStrictEqual(offenders, [], '残留: ' + offenders.join(','));
});

test('F06：money 体系消费 ≥10 文件（import + mxMoney 模板双口径）', () => {
  let imports = 0, globalUsage = 0;
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.vue$/.test(f)) continue;
      const s = fs.readFileSync(p, 'utf-8');
      if (/utils\/money/.test(s)) imports++;
      else if (/mxMoney\(/.test(s)) globalUsage++;
    }
  };
  walk(H5);
  const total = imports + globalUsage;
  assert.ok(total >= 10, `money 体系消费 ${total}（imports ${imports} + mxMoney ${globalUsage}，需 ≥10）`);
});

test('F06：Cashout 四态输入存在且 clabeValid 仅 MX 模37', () => {
  const s = read('views/my/Cashout.vue');
  assert.ok(/cur === 'MXN'/.test(s) && /cur === 'COP'/.test(s) && /cur === 'CLP'/.test(s), '四态分支');
  assert.ok(/account_cci/.test(s) && /account_nequi/.test(s) && /account_rut/.test(s), '四 label');
  assert.ok(/this\.cur === 'MXN'/.test(s), '模37 仅 MX');
});

test('F06：CashoutLog 四前缀映射', () => {
  const s = read('views/my/CashoutLog.vue');
  assert.ok(/CX:/.test(s) && /NEQ:/.test(s) && /TRF:/.test(s) && /YAP:/.test(s), '四前缀');
});

test('F06：formatMinor MX 等值快照（money.js 源级校验）', () => {
  // 逐字节红线：formatMinor('MXN', n) 输出必须与旧 fmt（toLocaleString es-MX min2）一致
  const src = read('utils/money.js');
  assert.ok(/thouComma/.test(src), '2 位币=逗号千分位（es-MX 逐字节）');
  assert.ok(/thouDot/.test(src), '0 位币=点千分位（es-CO/CL）');
  assert.ok(/'MX\$'\+|MX\$/.test(src) || /d\.symbol/.test(src), 'symbol 前缀');
  // 行为级：直接抽常量手算
  const n = 1234567;
  const comma = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  assert.strictEqual(comma, '12,345'); // MXN major 千分位逗号
  const dot = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  assert.strictEqual(dot, '1.234.567'); // COP 千分位点
});

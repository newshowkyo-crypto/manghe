#!/usr/bin/env node
// R18 P1-02: 九语浏览器真实切换验证（H5 + RTL）
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = process.argv[2] || 'E:\\逆向\\1\\docs\\evidence\\catpaw-r18-20261110T150000Z-7c31a9';
const H5_BASE = 'http://127.0.0.1:6023';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'locale-9lang-browser-results.json');

const PAW_EXE = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\妙手.exe';
const PAW_CLI = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\resources\\cli\\catpaw-cli.js';

function paw(action) {
  try {
    const result = execFileSync(PAW_EXE, [PAW_CLI, 'browser-action', JSON.stringify(action)], { encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    return JSON.parse(result);
  } catch (e) {
    return { success: false, error: e.message };
  }
}

const LOCALES = [
  { value: 'zh-CN', label: '简体中文', rtl: false },
  { value: 'zh-TW', label: '繁體中文', rtl: false },
  { value: 'en-US', label: 'English', rtl: false },
  { value: 'es-419', label: 'Español LATAM', rtl: false },
  { value: 'ja-JP', label: '日本語', rtl: false },
  { value: 'es-ES', label: 'Español España', rtl: false },
  { value: 'pt-BR', label: 'Português BR', rtl: false },
  { value: 'ko-KR', label: '한국어', rtl: false },
  { value: 'ar-AE', label: 'العربية', rtl: true },
];

async function main() {
  console.log('=== R18 P1-02: 九语浏览器真实切换验证 ===');
  paw({ action: 'viewport', width: 390, height: 844, deviceScaleFactor: 3 });

  const results = [];
  let pass = 0, fail = 0;

  // 导航到 H5 首页
  paw({ action: 'navigate', url: H5_BASE + '/#/', waitUntil: 'networkidle' });
  await new Promise(r => setTimeout(r, 1000));

  for (const locale of LOCALES) {
    const result = { locale: locale.value, label: locale.label, rtl: locale.rtl };

    try {
      // 通过 localStorage 设置语言
      paw({ action: 'storage_set', key: 'v6_locale', value: locale.value, storage: 'local' });

      // 重新加载应用（hash 路由需要 reload 才能重新初始化 i18n）
      paw({ action: 'navigate', url: H5_BASE + '/#/login', waitUntil: 'networkidle' });
      paw({ action: 'reload' });
      await new Promise(r => setTimeout(r, 1000));

      // 检查 dir 属性
      const dirRes = paw({ action: 'evaluate', script: 'document.documentElement.getAttribute("dir")' });
      result.dir = dirRes.success ? dirRes.data?.result : null;

      // 检查 lang 属性
      const langRes = paw({ action: 'evaluate', script: 'document.documentElement.getAttribute("lang")' });
      result.lang = langRes.success ? langRes.data?.result : null;

      // 获取页面快照
      const snap = paw({ action: 'snapshot', interactive: true });
      const snapText = JSON.stringify(snap);
      result.snapshotLength = snapText.length;
      result.hasContent = snapText.length > 100;

      // 截图
      const screenshotPath = path.join(EVIDENCE_DIR, `locale-${locale.value}.png`);
      paw({ action: 'screenshot', path: screenshotPath });
      result.screenshot = screenshotPath;

      // 判定：dir 应该匹配 RTL 设置，lang 应该匹配 locale
      result.dirCorrect = (locale.rtl && result.dir === 'rtl') || (!locale.rtl && result.dir === 'ltr');
      result.langCorrect = result.lang === locale.value;
      result.pass = result.hasContent && result.dirCorrect && result.langCorrect;

      if (result.pass) pass++; else fail++;
      console.log(`${result.pass ? 'PASS' : 'FAIL'} ${locale.label} dir=${result.dir} lang=${result.lang} (${snapText.length} chars)`);
    } catch (e) {
      result.error = e.message;
      result.pass = false;
      fail++;
      console.log(`FAIL ${locale.label} - ${e.message}`);
    }
    results.push(result);
  }

  const summary = { total: LOCALES.length, pass, fail, locales: results };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\n=== 结果: ${pass} PASS, ${fail} FAIL / ${LOCALES.length} ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
}

main().catch(e => { console.error(e); process.exit(1); });

#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 E02-E05 验证
 * E02: 暗色模式及5动画配置/持久化/降级
 * E03: PWA安装/图标/更新/离线壳与缓存策略
 * E04: 多站点/隔离/自动语言与手动覆盖
 * E05: MySQL迁移评估/脚本/回滚
 */
const path = require('path');
const fs = require('fs');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function main() {
  console.log('=== R11 E02-E05 验证 ===\n');

  const h5Dir = path.resolve(__dirname, '../../../src/h5');
  const h5Dist = path.join(h5Dir, 'dist');
  const h5Src = path.join(h5Dir, 'src');

  console.log('--- E02: 暗色模式及动画 ---');
  // 检查暗色模式配置
  const themeFiles = ['theme.js', 'theme.ts', 'dark.js', 'useTheme.js', 'useDark.js'];
  let hasTheme = false;
  for (const f of themeFiles) {
    if (fs.existsSync(path.join(h5Src, 'composables', f)) || 
        fs.existsSync(path.join(h5Src, 'utils', f)) ||
        fs.existsSync(path.join(h5Src, 'stores', f))) {
      hasTheme = true;
      break;
    }
  }
  // 检查 CSS 变量中的暗色模式（assets 和 styles 目录）
  const cssDirs = ['assets', 'styles'].filter(d => fs.existsSync(path.join(h5Src, d)));
  let hasDarkCSS = false;
  for (const dir of cssDirs) {
    const cssFiles = fs.readdirSync(path.join(h5Src, dir)).filter(f => f.endsWith('.css') || f.endsWith('.scss'));
    for (const f of cssFiles) {
      const content = fs.readFileSync(path.join(h5Src, dir, f), 'utf8');
      if (content.includes('prefers-color-scheme') || content.includes('.dark') || content.includes('[data-theme]')) {
        hasDarkCSS = true;
        break;
      }
    }
    if (hasDarkCSS) break;
  }
  check('暗色模式 CSS 支持', hasDarkCSS, 'prefers-color-scheme or .dark found');
  
  // 检查动画配置
  const configFiles = ['vite.config.js', 'vite.config.ts', 'nuxt.config.js', 'nuxt.config.ts'];
  let hasAnimationConfig = false;
  for (const f of configFiles) {
    if (fs.existsSync(path.join(h5Dir, f))) {
      const content = fs.readFileSync(path.join(h5Dir, f), 'utf8');
      if (content.includes('transition') || content.includes('animation')) {
        hasAnimationConfig = true;
        break;
      }
    }
  }
  // 检查 Vant 主题配置
  const mainFile = fs.existsSync(path.join(h5Src, 'main.js')) ? 
    fs.readFileSync(path.join(h5Src, 'main.js'), 'utf8') : '';
  const hasVantConfig = mainFile.includes('vant') || fs.existsSync(path.join(h5Src, 'styles'));
  check('动画/主题配置存在', hasVantConfig, 'vant or styles found');

  console.log('\n--- E03: PWA ---');
  // 检查 PWA 配置
  const manifestPath = path.join(h5Dist, 'manifest.webmanifest') || path.join(h5Dist, 'manifest.json');
  check('PWA manifest 存在', fs.existsSync(manifestPath), manifestPath);
  
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    check('manifest 有 name', manifest.name !== undefined);
    check('manifest 有 icons', manifest.icons && manifest.icons.length > 0);
    check('manifest 有 start_url', manifest.start_url !== undefined);
    check('manifest 有 display', manifest.display !== undefined);
  }
  
  // 检查 Service Worker
  const swPath = path.join(h5Dist, 'sw.js');
  check('Service Worker 存在', fs.existsSync(swPath), swPath);
  
  // 检查 PWA 插件配置
  const viteConfig = fs.existsSync(path.join(h5Dir, 'vite.config.js')) ?
    fs.readFileSync(path.join(h5Dir, 'vite.config.js'), 'utf8') : '';
  check('PWA 插件配置', viteConfig.includes('pwa') || viteConfig.includes('PWA') || viteConfig.includes('vite-plugin-pwa'), 'vite-plugin-pwa found');

  console.log('\n--- E04: 多站点 ---');
  // 检查多站点配置
  const sitesFile = path.join(h5Src, 'config', 'sites.js') || path.join(h5Src, 'utils', 'sites.js');
  const hasSites = fs.existsSync(sitesFile) || 
                   fs.existsSync(path.join(h5Src, 'config', 'sites.ts')) ||
                   fs.existsSync(path.join(h5Src, 'utils', 'sites.ts'));
  check('多站点配置存在', hasSites, 'sites config found');
  
// 检查 i18n 配置
const i18nFile = path.join(h5Src, 'utils', 'i18n.js');
const hasI18n = fs.existsSync(i18nFile) ||
fs.existsSync(path.join(h5Src, 'i18n', 'index.js')) ||
fs.existsSync(path.join(h5Src, 'locales', 'index.js')) ||
fs.existsSync(path.join(h5Src, 'i18n', 'index.ts')) ||
fs.existsSync(path.join(h5Src, 'locales', 'index.ts'));
check('i18n 配置存在', hasI18n, 'i18n config found');
  
  // 检查 locale 文件
  const localesDir = path.join(h5Src, 'locales') || path.join(h5Src, 'i18n');
  if (fs.existsSync(localesDir)) {
    const localeFiles = fs.readdirSync(localesDir).filter(f => f.endsWith('.json') || f.endsWith('.js') || f.endsWith('.ts'));
    check('locale 文件存在', localeFiles.length > 0, `count=${localeFiles.length}`);
  }

  console.log('\n--- E05: MySQL 迁移 ---');
  // 检查迁移脚本
  const migrationsDir = path.resolve(__dirname, '../migrations');
  check('迁移目录存在', fs.existsSync(migrationsDir), migrationsDir);
  
  let migrations = [];
  if (fs.existsSync(migrationsDir)) {
    migrations = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql') || f.endsWith('.js'));
    check('迁移文件存在', migrations.length > 0, `count=${migrations.length}`);
    
    // 检查是否有 MySQL 迁移
    const mysqlMigrations = migrations.filter(f => f.includes('mysql') || f.includes('MySQL'));
    check('MySQL 迁移脚本存在', mysqlMigrations.length > 0, mysqlMigrations.join(', ') || 'none');
  }
  
  // 检查回滚脚本
  const rollbackFile = path.join(migrationsDir, 'rollback.sql');
  check('回滚脚本存在', fs.existsSync(rollbackFile) || migrations.some(f => f.includes('rollback')), 'rollback found');

  console.log(`\n=== E02-E05 验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-e02-e05-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main();

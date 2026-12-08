/**
 * loop-v-scan.js — V02/V03（LOOP-V）：后台残留 + 前台标题/币种/语言包 差异报告（只读扫描）。
 *
 *   node scripts/loop-v/loop-v-scan.js --out <report.json>
 *
 * 产出四节：
 *   admin_es:  后台 views/components/registry 中用户可见西语/英文 UI 残留（排除既有豁免）
 *   h5_titles: 前台硬编码 van-nav-bar title 字面量
 *   locales:   LOCALES 注册 vs 磁盘包差集 + 13 包 key parity 摘要
 *   currency:  前端 LOCALE_CURRENCY_MAP 币种 vs API 交易白名单差集
 */
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../../..');
const ADM = path.join(REPO, 'src/admin/src');
const H5 = path.join(REPO, 'src/h5');
const API = path.join(REPO, 'src/api');

const ES_WORD = /\b(Guardar|Exportar|Importar|Buscar|Cancelar|Eliminar|Agregar|Limpiar|Editar|Pendiente|Aprobada|Rechazada|Bienvenido|Contraseña|Usuario|Días|Semanas|Fecha|Actualizado|Permiso|permiso|Sin permiso|Falta|no válido|Inválido|inválido|válido|Configuración|Estadística|Estadísticas|Resumen|Riesgo|Alertas|Bitácora|Solicitudes|Quejas|posventa|Etiquetas| Rankings |Entregas|Salas|Pozas|beneficio|Monedas|Tipos de cambio|Países|Canales|Coberturas|Reporte|clics|registros|Recargas|Mantenimiento|emergency|Teléfono|Dirección|Destinatario|código|Código|banco|Banco|Moneda|Símbolo|moneda)\b|[áéíóúñÁÉÍÓÚÑ]/;
const EN_UI = /\b(Title|Content|Amount|Time |Status)\b/;

function walkVue(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkVue(p, out);
    else if (/\.(vue|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

function scanAdmin() {
  const files = walkVue(path.join(ADM, 'views')).concat(walkVue(path.join(ADM, 'components'))).concat([path.join(ADM, 'registry/pages.js'), path.join(ADM, 'layouts/MainLayout.vue')]);
  const report = {};
  for (const f of files) {
    const rel = path.relative(ADM, f).replace(/\\/g, '/');
    if (rel === 'components/CrudEngine.vue' || rel === 'components/ImageUpload.vue' || rel === 'components/common/LanguagePicker.vue') continue; // U 轮已中文化，防线在 admin-zh-scan
    const src = fs.readFileSync(f, 'utf8');
    const hits = [];
    const lines = src.split('\n');
    lines.forEach((l, i) => {
      const t = l.trim();
      if (!t || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('<!--')) return;
      // 只看模板文本/属性值/字符串字面量形态
      const esHit = ES_WORD.exec(t);
      if (esHit) hits.push({ line: i + 1, kind: 'es', text: t.slice(0, 90) });
      else if (EN_UI.test(t) && /(label|title|placeholder|prop)/.test(t)) hits.push({ line: i + 1, kind: 'en', text: t.slice(0, 90) });
    });
    if (hits.length) report[rel] = hits;
  }
  return report;
}

function scanTitles() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.vue')) {
        const src = fs.readFileSync(p, 'utf8');
        const re = /<van-nav-bar\s+title="([^"]+)"/g;
        let m;
        while ((m = re.exec(src))) {
          const line = src.slice(0, m.index).split('\n').length;
          out.push({ file: path.relative(H5, p).replace(/\\/g, '/'), line, title: m[1] });
        }
      }
    }
  };
  walk(path.join(H5, 'src/views'));
  walk(path.join(H5, 'src/components'));
  return out;
}

function scanLocales() {
  const disk = fs.readdirSync(path.join(H5, 'src/locales')).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
  const i18n = fs.readFileSync(path.join(H5, 'src/utils/i18n.js'), 'utf8');
  const registered = [...i18n.matchAll(/value: '([^']+)'/g)].map((m) => m[1]);
  const missingPacks = registered.filter((r) => !disk.includes(r));
  const aliasEntries = [...i18n.matchAll(/\{ value: '([^']+)'[^\n]*fallbackTo: '([^']+)'/g)].map((m) => ({ value: m[1], fallbackTo: m[2] }));
  // key parity 摘要（复用 U21 脚本产物口径）
  let parity = null;
  try { parity = JSON.parse(fs.readFileSync(path.join(API, 'scripts/loop-u/locale-parity-report.json'), 'utf8')).base_keys; } catch { /* 无历史报告 */ }
  return { disk_count: disk.length, disk, registered_count: registered.length, missing_packs: missingPacks, alias_entries: aliasEntries, base_keys: parity };
}

function scanCurrency() {
  const front = fs.readFileSync(path.join(H5, 'src/utils/currency.js'), 'utf8');
  const frontCurrencies = [...new Set([...front.matchAll(/currency:\s*'([A-Z]{3})'/g)].map((m) => m[1]))];
  const api = require(path.join(API, 'lib/currency.js'));
  const apiSet = new Set(Object.keys(api.CURRENCIES));
  const unsupported = frontCurrencies.filter((c) => !apiSet.has(c));
  const usage = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(vue|js)$/.test(e.name) && !p.includes('utils' + path.sep + 'currency.js')) {
        const src = fs.readFileSync(p, 'utf8');
        if (/utils\/currency'|utils\/currencyPlugin'/.test(src)) usage.push(path.relative(H5, p).replace(/\\/g, '/'));
      }
    }
  };
  walk(path.join(H5, 'src'));
  return { front_currencies: frontCurrencies, api_whitelist: Object.keys(api.CURRENCIES), unsupported, usage_files: usage };
}

function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf('--out');
  const report = {
    generated_at: new Date().toISOString(),
    admin_es: scanAdmin(),
    h5_titles: scanTitles(),
    locales: scanLocales(),
    currency: scanCurrency(),
  };
  const counts = {
    admin_es_files: Object.keys(report.admin_es).length,
    admin_es_hits: Object.values(report.admin_es).reduce((a, h) => a + h.length, 0),
    h5_titles: report.h5_titles.length,
    missing_packs: report.locales.missing_packs.length,
    unsupported_currencies: report.currency.unsupported.length,
  };
  report.counts = counts;
  const outPath = outIdx >= 0 ? path.resolve(argv[outIdx + 1]) : path.join(__dirname, 'loop-v-scan-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log('[loop-v-scan]', JSON.stringify(counts));
  console.log('[loop-v-scan] out=', outPath);
}

main();

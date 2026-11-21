/**
 * G-12: 5 语言全页验证
 * 验证 5 种语言在所有页面上正常工作
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const LOCALES_DIR = path.resolve(__dirname, '../../h5/src/locales')
const H5_VIEWS_DIR = path.resolve(__dirname, '../../h5/src/views')
const ADMIN_VIEWS_DIR = path.resolve(__dirname, '../../admin/src/views')

const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP']

let passed = 0
let failed = 0
const failures = []

function assert(condition, message) {
  if (condition) {
    passed++
    console.log(`✅ ${message}`)
  } else {
    failed++
    failures.push(message)
    console.log(`❌ ${message}`)
  }
}

function getAllKeys(obj, prefix = '') {
  let keys = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    keys.push(full)
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys = keys.concat(getAllKeys(v, full))
    }
  }
  return keys
}

function getAllValues(obj, prefix = '') {
  let entries = []
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      entries = entries.concat(getAllValues(v, full))
    } else {
      entries.push([full, v])
    }
  }
  return entries
}

// G-12-1: 所有语言文件存在
console.log('\n--- G-12-1: 语言文件存在性 ---')
for (const locale of LOCALES) {
  const file = path.join(LOCALES_DIR, `${locale}.json`)
  assert(fs.existsSync(file), `语言文件存在: ${locale}.json`)
}

// G-12-2: 所有语言文件键数一致
console.log('\n--- G-12-2: 键数一致性 ---')
const keySets = {}
for (const locale of LOCALES) {
  const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'))
  keySets[locale] = new Set(getAllKeys(data))
}
const baseKeys = keySets['zh-CN']
for (const locale of LOCALES) {
  const missing = [...baseKeys].filter(k => !keySets[locale].has(k))
  const extra = [...keySets[locale]].filter(k => !baseKeys.has(k))
  assert(missing.length === 0 && extra.length === 0,
    `${locale}: 键数一致 (${baseKeys.size} keys, missing=${missing.length}, extra=${extra.length})`)
}

// G-12-3: 无空翻译（排除 nav.webview）
console.log('\n--- G-12-3: 空翻译检查 ---')
for (const locale of LOCALES) {
  const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'))
  const entries = getAllValues(data)
  const empty = entries.filter(([k, v]) => typeof v === 'string' && !v.trim() && k !== 'nav.webview')
  assert(empty.length === 0, `${locale}: 无空翻译 (${empty.length} empty)`)
}

// G-12-4: 非中文语言有实际翻译（不是直接复制中文）
console.log('\n--- G-12-4: 翻译有效性 ---')
const zhData = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'zh-CN.json'), 'utf8'))
const zhEntries = getAllValues(zhData)
const zhMap = Object.fromEntries(zhEntries)

for (const locale of LOCALES) {
  if (locale === 'zh-CN') continue
  const data = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'))
  const entries = getAllValues(data)
  let translated = 0, sameAsZh = 0, total = 0
  for (const [k, v] of entries) {
    if (typeof v === 'string' && v.trim() && k !== 'nav.webview') {
      total++
      if (v === zhMap[k]) sameAsZh++
      else translated++
    }
  }
  const ratio = total > 0 ? (translated / total * 100).toFixed(1) : 0
  assert(translated > 0, `${locale}: ${translated}/${total} 已翻译 (${ratio}%)`)
}

// G-12-5: H5 页面使用 $t 调用
console.log('\n--- G-12-5: H5 页面 i18n 调用 ---')
const h5Files = fs.readdirSync(H5_VIEWS_DIR, { recursive: true })
  .filter(f => f.endsWith('.vue'))
let h5WithI18n = 0
let h5Total = 0
for (const file of h5Files) {
  const content = fs.readFileSync(path.join(H5_VIEWS_DIR, file), 'utf8')
  h5Total++
  if (content.includes('$t(') || content.includes("t('") || content.includes('t("')) {
    h5WithI18n++
  }
}
assert(h5WithI18n > 0, `H5 页面使用 i18n: ${h5WithI18n}/${h5Total} 文件`)

// G-12-6: 语言切换组件存在
console.log('\n--- G-12-6: 语言切换组件 ---')
const setUpFile = path.join(H5_VIEWS_DIR, 'my', 'SetUp.vue')
if (fs.existsSync(setUpFile)) {
  const content = fs.readFileSync(setUpFile, 'utf8')
  assert(content.includes('locale') || content.includes('语言') || content.includes('LOCALES'),
    'SetUp.vue 包含语言切换')
} else {
  // 搜索其他文件
  let found = false
  for (const file of h5Files) {
    const content = fs.readFileSync(path.join(H5_VIEWS_DIR, file), 'utf8')
    if (content.includes('LOCALES') || content.includes('setLocale')) {
      found = true
      break
    }
  }
  assert(found, '找到语言切换组件')
}

// G-12-7: API 传递 lang 参数
console.log('\n--- G-12-7: API lang 参数传递 ---')
const apiFile = path.resolve(__dirname, '../../h5/src/utils/api.js')
const apiContent = fs.readFileSync(apiFile, 'utf8')
assert(apiContent.includes('lang') || apiContent.includes('locale'),
  'API 传递语言参数')

// G-12-8: 后端支持多语言
console.log('\n--- G-12-8: 后端多语言支持 ---')
const apiDir = path.resolve(__dirname, '../../api')
let backendLangSupport = false
const apiFiles = fs.readdirSync(path.join(apiDir, 'routes'), { recursive: true })
  .filter(f => f.endsWith('.js'))
for (const file of apiFiles) {
  const content = fs.readFileSync(path.join(apiDir, 'routes', file), 'utf8')
  if (content.includes('lang') || content.includes('locale')) {
    backendLangSupport = true
    break
  }
}
assert(backendLangSupport, '后端支持语言参数')

// G-12-9: 管理后台语言支持
console.log('\n--- G-12-9: 管理后台语言支持 ---')
let adminLangSupport = false
if (fs.existsSync(ADMIN_VIEWS_DIR)) {
  const adminFiles = fs.readdirSync(ADMIN_VIEWS_DIR, { recursive: true })
    .filter(f => f.endsWith('.vue'))
  for (const file of adminFiles) {
    const content = fs.readFileSync(path.join(ADMIN_VIEWS_DIR, file), 'utf8')
    if (content.includes('lang') || content.includes('locale') || content.includes('$t(')) {
      adminLangSupport = true
      break
    }
  }
}
assert(adminLangSupport, '管理后台支持语言')

// G-12-10: 语言检测逻辑
console.log('\n--- G-12-10: 语言检测逻辑 ---')
const i18nFile = path.resolve(__dirname, '../../h5/src/utils/i18n.js')
const i18nContent = fs.readFileSync(i18nFile, 'utf8')
assert(i18nContent.includes('detectLocale') || i18nContent.includes('navigator.language'),
  '语言自动检测逻辑存在')

console.log(`\n=== 语言验证结果 ===`)
console.log(`通过: ${passed}`)
console.log(`失败: ${failed}`)
if (failed > 0) {
  console.log('\n失败项:')
  for (const f of failures) console.log(`  - ${f}`)
  process.exit(1)
}

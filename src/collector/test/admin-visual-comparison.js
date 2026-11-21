/**
 * G-14: 93 后台页面对照
 * 验证后台页面注册表、路由、组件和原版探查截图
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const require = createRequire(import.meta.url)

const ADMIN_DIR = path.resolve(__dirname, '../../admin/src')
const REGISTRY_FILE = path.join(ADMIN_DIR, 'registry/pages.js')
const PROBE_ADMIN_DIR = path.resolve(__dirname, '../../probe/out/admin')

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

// G-14-1: 注册表文件存在
console.log('\n--- G-14-1: 注册表文件 ---')
assert(fs.existsSync(REGISTRY_FILE), 'pages.js 注册表存在')

// G-14-2: 页面数量
console.log('\n--- G-14-2: 页面数量 ---')
const registryContent = fs.readFileSync(REGISTRY_FILE, 'utf8')
const pathMatches = registryContent.match(/path:\s*['"]([^'"]+)['"]/g) || []
const pageCount = pathMatches.length
assert(pageCount >= 93, `注册页面数: ${pageCount}/93`)

// G-14-3: 页面类型分布
console.log('\n--- G-14-3: 页面类型分布 ---')
const typeMatches = registryContent.match(/type:\s*['"](\w+)['"]/g) || []
const typeCounts = {}
for (const t of typeMatches) {
  const type = t.match(/type:\s*['"](\w+)['"]/)[1]
  typeCounts[type] = (typeCounts[type] || 0) + 1
}
console.log('  类型分布:', JSON.stringify(typeCounts))
assert(typeCounts['crud'] > 0, `CRUD 页面: ${typeCounts['crud'] || 0}`)
assert(typeCounts['config'] > 0, `配置页面: ${typeCounts['config'] || 0}`)
assert(typeCounts['dashboard'] > 0, `仪表盘页面: ${typeCounts['dashboard'] || 0}`)
assert(typeCounts['custom'] > 0, `自定义页面: ${typeCounts['custom'] || 0}`)

// G-14-4: 自定义组件存在
console.log('\n--- G-14-4: 自定义组件存在性 ---')
const componentMatches = registryContent.match(/component:\s*['"]([^'"]+)['"]/g) || []
const components = new Set()
for (const c of componentMatches) {
  const comp = c.match(/component:\s*['"]([^'"]+)['"]/)[1]
  components.add(comp)
}
console.log(`  自定义组件: ${components.size} 个`)
let componentsExist = 0
const missingComponents = []
for (const comp of components) {
  const compPath = path.join(ADMIN_DIR, 'views', `${comp}.vue`)
  if (fs.existsSync(compPath)) {
    componentsExist++
  } else {
    missingComponents.push(comp)
  }
}
assert(componentsExist >= components.size - 2, `自定义组件存在: ${componentsExist}/${components.size}`)
if (missingComponents.length > 0) {
  console.log('  缺失组件:', missingComponents.join(', '))
}

// G-14-5: CrudEngine 通用组件存在
console.log('\n--- G-14-5: CrudEngine 组件 ---')
const crudEnginePath = path.join(ADMIN_DIR, 'components/CrudEngine.vue')
assert(fs.existsSync(crudEnginePath), 'CrudEngine.vue 存在')

// G-14-6: 原版后台截图存在
console.log('\n--- G-14-6: 原版后台截图 ---')
const probeDirs = fs.existsSync(PROBE_ADMIN_DIR)
  ? fs.readdirSync(PROBE_ADMIN_DIR).filter(d => {
      return fs.statSync(path.join(PROBE_ADMIN_DIR, d)).isDirectory()
    })
  : []
assert(probeDirs.length >= 3, `原版后台截图: ${probeDirs.length} 页`)

// G-14-7: 后台路由配置
console.log('\n--- G-14-7: 后台路由配置 ---')
const routerFile = path.join(ADMIN_DIR, 'router/index.js')
if (fs.existsSync(routerFile)) {
  const routerContent = fs.readFileSync(routerFile, 'utf8')
  // 检查是否使用动态路由加载
  const hasDynamicRoutes = routerContent.includes('import.meta.glob') ||
    routerContent.includes('require.context') ||
    routerContent.includes('PAGES')
  assert(hasDynamicRoutes, '后台使用动态路由加载')
} else {
  console.log('  ⚠️ 路由文件不存在')
}

// G-14-8: 后台页面菜单分组
console.log('\n--- G-14-8: 菜单分组 ---')
const moduleMatches = registryContent.match(/module:\s*['"]([^'"]+)['"]/g) || []
const modules = new Set()
for (const m of moduleMatches) {
  const mod = m.match(/module:\s*['"]([^'"]+)['"]/)[1]
  modules.add(mod)
}
console.log(`  菜单分组: ${modules.size} 个 (${[...modules].join(', ')})`)
assert(modules.size >= 10, `菜单分组数量: ${modules.size}`)

// G-14-9: 后台页面字段配置
console.log('\n--- G-14-9: 字段配置 ---')
// 检查是否包含必要的字段类型
const fieldTypes = ['text', 'number', 'textarea', 'select', 'switch', 'datetime', 'image']
let typesFound = 0
for (const type of fieldTypes) {
  if (registryContent.includes(`type: '${type}'`) || registryContent.includes(`type: "${type}"`)) {
    typesFound++
  }
}
assert(typesFound >= 6, `字段类型: ${typesFound}/${fieldTypes.length}`)

// G-14-10: 后台页面搜索/筛选配置
console.log('\n--- G-14-10: 搜索配置 ---')
// 检查是否有 search: true 的字段
const searchFields = registryContent.match(/search:\s*true/g) || []
assert(searchFields.length >= 50, `搜索字段: ${searchFields.length}`)

// G-14-11: 后台页面表格列配置
console.log('\n--- G-14-11: 表格列配置 ---')
const columnFields = registryContent.match(/column:\s*true/g) || []
assert(columnFields.length >= 100, `表格列: ${columnFields.length}`)

// G-14-12: 后台页面表单配置
console.log('\n--- G-14-12: 表单配置 ---')
const formFields = registryContent.match(/form:\s*true/g) || []
assert(formFields.length >= 50, `表单字段: ${formFields.length}`)

// G-14-13: 后台仪表盘组件
console.log('\n--- G-14-13: 仪表盘组件 ---')
const dashboardComponents = [
  'Dashboard',
  'config/OverseasOverview',
  'member/TagDashboard',
  'risk/RiskDashboard',
  'statistics/OverallStatistics',
  'statistics/UserGameSummary',
]
let dashboardsExist = 0
for (const comp of dashboardComponents) {
  const compPath = path.join(ADMIN_DIR, 'views', `${comp}.vue`)
  if (fs.existsSync(compPath)) dashboardsExist++
}
assert(dashboardsExist >= 6, `仪表盘组件: ${dashboardsExist}/${dashboardComponents.length}`)

// G-14-14: 后台布局组件
console.log('\n--- G-14-14: 布局组件 ---')
const layoutPath = path.join(ADMIN_DIR, 'layouts/MainLayout.vue')
assert(fs.existsSync(layoutPath), 'MainLayout.vue 存在')

// G-14-15: 后台登录页面
console.log('\n--- G-14-15: 登录页面 ---')
const loginPath = path.join(ADMIN_DIR, 'views/Login.vue')
assert(fs.existsSync(loginPath), 'Login.vue 存在')

// G-14-16: 后台 API 路由覆盖
console.log('\n--- G-14-16: API 路由覆盖 ---')
const apiRoutesDir = path.resolve(__dirname, '../../api/routes')
const apiRouteFiles = fs.readdirSync(apiRoutesDir).filter(f => f.endsWith('.js'))
console.log(`  API 路由文件: ${apiRouteFiles.length} 个`)
assert(apiRouteFiles.length >= 10, `API 路由文件: ${apiRouteFiles.length}`)

// G-14-17: 后台页面 CRUD 操作
console.log('\n--- G-14-17: CRUD 操作 ---')
// 检查 CrudEngine 是否支持增删改查
const crudContent = fs.existsSync(crudEnginePath)
  ? fs.readFileSync(crudEnginePath, 'utf8')
  : ''
assert(crudContent.includes('add') || crudContent.includes('create') || crudContent.includes('新增'),
  'CrudEngine 支持新增')
assert(crudContent.includes('edit') || crudContent.includes('update') || crudContent.includes('编辑'),
  'CrudEngine 支持编辑')
assert(crudContent.includes('delete') || crudContent.includes('删除'),
  'CrudEngine 支持删除')
assert(crudContent.includes('search') || crudContent.includes('筛选') || crudContent.includes('搜索'),
  'CrudEngine 支持搜索')

// G-14-18: 后台页面导出功能
console.log('\n--- G-14-18: 导出功能 ---')
assert(crudContent.includes('export') || crudContent.includes('导出'),
  'CrudEngine 支持导出')

// G-14-19: 后台页面分页
console.log('\n--- G-14-19: 分页功能 ---')
assert(crudContent.includes('page') || crudContent.includes('分页') || crudContent.includes('pagination'),
  'CrudEngine 支持分页')

// G-14-20: 后台页面权限控制
console.log('\n--- G-14-20: 权限控制 ---')
const authManagePath = path.join(ADMIN_DIR, 'views/system/AuthManage.vue')
if (fs.existsSync(authManagePath)) {
  const authContent = fs.readFileSync(authManagePath, 'utf8')
  assert(authContent.includes('role') || authContent.includes('permission') || authContent.includes('权限'),
    '权限管理页面存在')
} else {
  console.log('  ⚠️ AuthManage.vue 不存在')
}

console.log(`\n=== 后台页面对照结果 ===`)
console.log(`通过: ${passed}`)
console.log(`失败: ${failed}`)
if (failed > 0) {
  console.log('\n失败项:')
  for (const f of failures) console.log(`  - ${f}`)
  process.exit(1)
}

/**
 * A02: 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验
 *
 * 验收标准：素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const require2 = createRequire(path.resolve(__dirname, '../../api/index.js'));
const Database = require2('better-sqlite3');

const DB_PATH = path.resolve(__dirname, '../../../docs/evidence/r6-s01-20261108-162052/runtime.db');
const db = new Database(DB_PATH, { readonly: true });

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`  ✗ ${name}: ${e.message}`);
    failed++;
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || '断言失败');
}

console.log('=== A02: 素材管理、上传、导入导出/批量、维护/版本配置按实际允许动作核验 ===\n');

// ==================== 1. 素材管理（上传文件管理） ====================
console.log('--- 1. 素材管理（上传文件管理） ---');

const uploadFiles = db.prepare('SELECT * FROM upload_files').all();
const uploadFile = db.prepare('SELECT * FROM upload_file').all();

test('upload_files表存在且有数据', () => {
  assert(uploadFiles.length > 0, 'upload_files无数据');
});

test('upload_files记录有name/path/size', () => {
  for (const r of uploadFiles) {
    assert(r.name, 'name缺失');
    assert(r.path, 'path缺失');
    assert(r.size !== undefined, 'size缺失');
  }
});

test('upload_file表（API上传记录）有数据', () => {
  assert(uploadFile.length > 0, 'upload_file无数据');
});

test('upload_file记录有filename/filepath/mime/size', () => {
  for (const r of uploadFile) {
    assert(r.filename, 'filename缺失');
    assert(r.filepath, 'filepath缺失');
    assert(r.mime, 'mime缺失');
    assert(r.size !== undefined, 'size缺失');
  }
});

test('upload_file记录有uploader_id', () => {
  for (const r of uploadFile) {
    assert(r.uploader_id !== null && r.uploader_id !== undefined, 'uploader_id缺失');
  }
});

// ==================== 2. 上传功能（API路由） ====================
console.log('\n--- 2. 上传功能（API路由） ---');

const uploadJs = fs.readFileSync(path.resolve(__dirname, '../../api/routes/upload.js'), 'utf8');

test('upload.js存在', () => {
  assert(fs.existsSync(path.resolve(__dirname, '../../api/routes/upload.js')), 'upload.js不存在');
});

test('upload.js有POST /image端点', () => {
  assert(uploadJs.includes("router.post('/image'"), 'POST /image端点缺失');
});

test('upload.js有POST /upload端点', () => {
  assert(uploadJs.includes("router.post('/upload'"), 'POST /upload端点缺失');
});

test('upload.js有文件大小限制', () => {
  assert(uploadJs.includes('maxFileSize'), '文件大小限制缺失');
});

test('upload.js有文件类型白名单', () => {
  assert(uploadJs.includes('allowedTypes'), '文件类型白名单缺失');
});

test('upload.js有magic number验证', () => {
  assert(uploadJs.includes('validateFileType'), 'magic number验证缺失');
});

test('upload.js有multer文件过滤', () => {
  assert(uploadJs.includes('fileFilter'), 'multer文件过滤缺失');
});

test('upload.js有错误处理中间件', () => {
  assert(uploadJs.includes('router.use'), '错误处理中间件缺失');
});

test('upload.js记录上传到数据库', () => {
  assert(uploadJs.includes('recordUpload'), 'recordUpload缺失');
});

// ==================== 3. 导入导出/批量 ====================
console.log('\n--- 3. 导入导出/批量 ---');

const adminCrudJs = fs.readFileSync(path.resolve(__dirname, '../../api/routes/admin-crud.js'), 'utf8');
const crudEngineVue = fs.readFileSync(path.resolve(__dirname, '../src/components/CrudEngine.vue'), 'utf8');

test('admin-crud.js有batchDelete端点', () => {
  assert(adminCrudJs.includes("router.post('/:table/batchDelete'"), 'batchDelete端点缺失');
});

test('admin-crud.js的batchDelete需要adminAuth', () => {
  const batchDeleteLine = adminCrudJs.split('\n').find(l => l.includes("router.post('/:table/batchDelete'"));
  assert(batchDeleteLine && batchDeleteLine.includes('adminAuth'), 'batchDelete缺少adminAuth');
});

test('admin-crud.js的batchDelete有审计', () => {
  const batchDeleteLine = adminCrudJs.split('\n').find(l => l.includes("router.post('/:table/batchDelete'"));
  assert(batchDeleteLine && batchDeleteLine.includes('audit'), 'batchDelete缺少审计');
});

test('CrudEngine.vue有批量删除按钮', () => {
  assert(crudEngineVue.includes('handleBatchDelete'), '批量删除按钮缺失');
});

test('CrudEngine.vue有导出按钮', () => {
  assert(crudEngineVue.includes('handleExport'), '导出按钮缺失');
});

test('CrudEngine.vue有selection列', () => {
  assert(crudEngineVue.includes('type="selection"'), 'selection列缺失');
});

test('CrudEngine.vue导出使用list API', () => {
  assert(crudEngineVue.includes("apiPath('list')"), '导出API调用缺失');
});

test('CrudEngine.vue导出有limit参数', () => {
  assert(crudEngineVue.includes('limit'), '导出limit参数缺失');
});

// ==================== 4. 维护配置 ====================
console.log('\n--- 4. 维护配置 ---');

const configMaintenance = db.prepare('SELECT * FROM config_maintenance').all();
const adminJs = fs.readFileSync(path.resolve(__dirname, '../../api/routes/admin.js'), 'utf8');

test('config_maintenance表有数据', () => {
  assert(configMaintenance.length > 0, 'config_maintenance无数据');
});

test('config_maintenance有enabled和message字段', () => {
  for (const r of configMaintenance) {
    assert(r.enabled !== undefined, 'enabled缺失');
    assert(r.message !== undefined, 'message缺失');
  }
});

test('admin.js有data_clean/list端点', () => {
  assert(adminJs.includes("router.get('/data_clean/list'"), 'data_clean/list端点缺失');
});

test('admin.js有data_clean/execute端点', () => {
  assert(adminJs.includes("router.post('/data_clean/execute'"), 'data_clean/execute端点缺失');
});

test('data_clean/list需要adminAuth', () => {
  const line = adminJs.split('\n').find(l => l.includes('data_clean/list'));
  assert(line.includes('adminAuth'), 'data_clean/list缺少adminAuth');
});

test('data_clean/execute需要adminAuth', () => {
  const line = adminJs.split('\n').find(l => l.includes('data_clean/execute'));
  assert(line.includes('adminAuth'), 'data_clean/execute缺少adminAuth');
});

test('data_clean/execute有审计记录', () => {
  assert(adminJs.includes("'data_clean'"), 'data_clean审计缺失');
});

test('data_clean支持6种清理类型', () => {
  const types = ['login_log', 'operation_log', 'draw_audit', 'money_log', 'risk_alert', 'security_protect_log'];
  for (const t of types) {
    assert(adminJs.includes(t), `缺少清理类型: ${t}`);
  }
});

// ==================== 5. 版本配置 ====================
console.log('\n--- 5. 版本配置 ---');

const versionManager = db.prepare('SELECT * FROM version_manager').all();

test('version_manager表有数据', () => {
  assert(versionManager.length > 0, 'version_manager无数据');
});

test('version_manager记录有version/changelog/force/status', () => {
  for (const r of versionManager) {
    assert(r.version, 'version缺失');
    assert(r.changelog !== undefined, 'changelog缺失');
    assert(r.force !== undefined, 'force缺失');
    assert(r.status !== undefined, 'status缺失');
  }
});

test('version_manager有强制更新记录', () => {
  const forced = versionManager.filter(r => r.force === 1);
  assert(forced.length > 0, '无强制更新记录');
});

test('version_manager有非强制更新记录', () => {
  const nonForced = versionManager.filter(r => r.force === 0);
  assert(nonForced.length > 0, '无非强制更新记录');
});

// ==================== 6. 图库存储配置 ====================
console.log('\n--- 6. 图库存储配置 ---');

const configUpload = db.prepare('SELECT * FROM config_upload').all();

test('config_upload表有数据', () => {
  assert(configUpload.length > 0, 'config_upload无数据');
});

test('config_upload有upload_driver配置', () => {
  const driver = configUpload.find(r => r.key === 'upload_driver');
  assert(driver, 'upload_driver配置缺失');
  assert(driver.value === 'local', 'upload_driver值不正确');
});

test('config_upload有max_size配置', () => {
  const maxSize = configUpload.find(r => r.key === 'max_size');
  assert(maxSize, 'max_size配置缺失');
  assert(parseInt(maxSize.value) > 0, 'max_size值不正确');
});

test('config_upload有allowed_types配置', () => {
  const allowed = configUpload.find(r => r.key === 'allowed_types');
  assert(allowed, 'allowed_types配置缺失');
  assert(allowed.value.includes('jpg'), 'allowed_types缺少jpg');
});

// ==================== 7. 页面注册与路由覆盖 ====================
console.log('\n--- 7. 页面注册与路由覆盖 ---');

const pagesJs = fs.readFileSync(path.resolve(__dirname, '../src/registry/pages.js'), 'utf8');

test('pages.js注册upload_files页面', () => {
  assert(pagesJs.includes("path: '/upload_files'"), 'upload_files页面未注册');
});

test('pages.js注册config/upload页面', () => {
  assert(pagesJs.includes("path: '/config/upload'"), 'config/upload页面未注册');
});

test('pages.js注册config/maintenance页面', () => {
  assert(pagesJs.includes("path: '/config/maintenance'"), 'config/maintenance页面未注册');
});

test('pages.js注册version_manager页面', () => {
  assert(pagesJs.includes("path: '/version_manager'"), 'version_manager页面未注册');
});

test('pages.js注册sys_data_del页面', () => {
  assert(pagesJs.includes("path: '/config/sys_data_del'"), 'sys_data_del页面未注册');
});

test('upload_files页面type为crud', () => {
  const match = pagesJs.match(/path: '\/upload_files'.*?type: '(\w+)'/);
  assert(match && match[1] === 'crud', 'upload_files页面type不是crud');
});

test('version_manager页面type为crud', () => {
  const match = pagesJs.match(/path: '\/version_manager'.*?type: '(\w+)'/);
  assert(match && match[1] === 'crud', 'version_manager页面type不是crud');
});

test('config/upload页面type为config', () => {
  const match = pagesJs.match(/path: '\/config\/upload'.*?type: '(\w+)'/);
  assert(match && match[1] === 'config', 'config/upload页面type不是config');
});

test('config/maintenance页面type为config', () => {
  const match = pagesJs.match(/path: '\/config\/maintenance'.*?type: '(\w+)'/);
  assert(match && match[1] === 'config', 'config/maintenance页面type不是config');
});

// ==================== 8. 数据库Schema注册 ====================
console.log('\n--- 8. 数据库Schema注册 ---');

test('admin-crud.js注册upload_files表', () => {
  assert(adminCrudJs.includes("'upload_files'"), 'upload_files表未注册');
});

test('admin-crud.js注册version_manager表', () => {
  assert(adminCrudJs.includes("'version_manager'"), 'version_manager表未注册');
});

test('admin-crud.js注册config_upload表', () => {
  assert(adminCrudJs.includes("'config_upload'"), 'config_upload表未注册');
});

test('admin-crud.js注册config_maintenance表', () => {
  assert(adminCrudJs.includes("'config_maintenance'"), 'config_maintenance表未注册');
});

test('admin-crud.js注册upload_file表', () => {
  assert(adminCrudJs.includes("'upload_file'"), 'upload_file表未注册');
});

// ==================== 9. 数据清理前端组件 ====================
console.log('\n--- 9. 数据清理前端组件 ---');

const dataCleanVue = fs.readFileSync(path.resolve(__dirname, '../src/views/config/DataClean.vue'), 'utf8');

test('DataClean.vue存在', () => {
  assert(fs.existsSync(path.resolve(__dirname, '../src/views/config/DataClean.vue')), 'DataClean.vue不存在');
});

test('DataClean.vue有6种清理项', () => {
  const items = ['login_log', 'operation_log', 'draw_audit', 'money_log', 'cache', 'temp'];
  for (const item of items) {
    assert(dataCleanVue.includes(item), `缺少清理项: ${item}`);
  }
});

test('DataClean.vue调用data_clean/list', () => {
  assert(dataCleanVue.includes('/data_clean/list'), 'data_clean/list调用缺失');
});

test('DataClean.vue调用data_clean/execute', () => {
  assert(dataCleanVue.includes('/data_clean/execute'), 'data_clean/execute调用缺失');
});

test('DataClean.vue有确认对话框', () => {
  assert(dataCleanVue.includes('ElMessageBox.confirm'), '确认对话框缺失');
});

// ==================== 10. 上传安全约束 ====================
console.log('\n--- 10. 上传安全约束 ---');

test('upload.js限制文件大小5MB', () => {
  assert(uploadJs.includes('5 * 1024 * 1024'), '5MB限制缺失');
});

test('upload.js限制文件类型', () => {
  assert(uploadJs.includes("['jpg', 'jpeg', 'png', 'webp', 'gif']"), '文件类型限制缺失');
});

test('upload.js使用安全文件名', () => {
  assert(uploadJs.includes('crypto.randomBytes'), '安全文件名生成缺失');
});

test('upload.js验证失败删除文件', () => {
  assert(uploadJs.includes('fs.unlinkSync'), '验证失败删除文件缺失');
});

test('upload.js有multer错误处理', () => {
  assert(uploadJs.includes('MulterError'), 'multer错误处理缺失');
});

test('upload.js有LIMIT_FILE_SIZE处理', () => {
  assert(uploadJs.includes('LIMIT_FILE_SIZE'), 'LIMIT_FILE_SIZE处理缺失');
});

// ==================== 结果 ====================
console.log(`\n=== 验证结果 ===`);
console.log(`通过: ${passed}`);
console.log(`失败: ${failed}`);

if (failed === 0) {
  console.log('\n✅ 所有A02验证通过');
} else {
  console.log(`\n❌ ${failed}项验证失败`);
  process.exit(1);
}

db.close();

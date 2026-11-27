/**
 * R6 统一测试配置模块
 *
 * 所有写测试脚本必须使用此模块获取配置，禁止硬编码：
 * - 主库路径
 * - API URL
 * - 端口号
 *
 * 安全规则：
 * 1. 写脚本缺 DB_PATH 非零退出
 * 2. 写脚本拒绝主库路径
 * 3. 只读脚本允许主库但记录警告
 * 4. R8修复：verifyDbIdentity 计算文件SHA-256 hash验证真实身份
 */

const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

// G-90（N52）+ L01：不再缺省指向库目录里的任何库文件（v6max.db 同在受保护的 base/database/
// 目录里，只是文件名不同）。主库身份按需解析：显式 MX_DB_PATH/DB_PATH 即视为「当前主库」，
// 用于写脚本拒绝主库路径；两者都没有时 MAIN_DB_PATH 为 null——写脚本本就要求显式 DB_PATH
// （getDbPath(true) 抛错），assertNotMainDb 对 null 主库退化为不做主库比对。
const MAIN_DB_PATH = (process.env.MX_DB_PATH || process.env.DB_PATH)
  ? path.resolve(process.env.MX_DB_PATH || process.env.DB_PATH)
  : null;

/**
 * 获取 API URL
 * @param {boolean} required - 是否必须（写脚本为 true）
 * @returns {string} API 基础 URL
 * @throws {Error} 写脚本缺配置时抛出
 */
function getApiUrl(required = true) {
  const url = process.env.TEST_API_URL;
  if (!url) {
    if (required) {
      throw new Error('TEST_API_URL environment variable is required for write tests');
    }
    return null;
  }
  const parsed = new URL(url);
  if (required && (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || parsed.pathname!=='/' || parsed.username || parsed.password || parsed.search || parsed.hash)) {
    throw new Error('Write tests require a local 127.0.0.1 HTTP fixture');
  }
  return url;
}

/**
 * 获取测试库路径（必须显式配置）
 * @param {boolean} required - 是否必须（写脚本为 true）
 * @returns {string} 数据库绝对路径
 * @throws {Error} 缺配置或指向主库时抛出
 */
function getDbPath(required = true) {
  const dbPath = process.env.DB_PATH;
  if (!dbPath) {
    if (required) {
      throw new Error('DB_PATH environment variable is required for write tests');
    }
    return MAIN_DB_PATH;
  }
  if (required && !path.isAbsolute(dbPath)) throw new Error('Write tests require an absolute DB_PATH');
  const resolved = path.resolve(dbPath);
  if (required) assertNotMainDb(resolved);
  return resolved;
}

/**
 * 断言非主库（写脚本必须调用）
 * @param {string} dbPath - 数据库路径
 * @throws {Error} 指向主库时抛出
 */
function assertNotMainDb(dbPath) {
  const resolved = path.resolve(dbPath);
  if (!MAIN_DB_PATH) {
    // L01：无显式主库路径（MX_DB_PATH/DB_PATH 均未设）时没有可比对的主库——
    // 不回落库目录缺省文件（G-90）；仍保留存在性与硬链接检查。
    if (!fs.existsSync(resolved)) throw new Error('Test database must already exist');
    const real = fs.realpathSync(resolved);
    if (fs.statSync(real).nlink > 1) throw new Error('Write tests require a private database copy, not a hard link');
    return;
  }
  const main = path.resolve(MAIN_DB_PATH);
  if (resolved.toLowerCase() === main.toLowerCase()) {
    throw new Error('Refusing to use main database for write tests');
  }
  if (!fs.existsSync(resolved)) throw new Error('Test database must already exist');
  const real = fs.realpathSync(resolved);
  if(fs.statSync(real).nlink>1)throw new Error('Write tests require a private database copy, not a hard link');
  const realMain = fs.existsSync(main) ? fs.realpathSync(main) : main;
  if (real.toLowerCase() === realMain.toLowerCase()) throw new Error('Test database resolves to main');
  if (fs.existsSync(main)) {
    const a=fs.statSync(real), b=fs.statSync(realMain);
    if (a.dev===b.dev && a.ino===b.ino) throw new Error('Test database is a hard link to main');
  }
  // Once a handoff freezes evidence, only its explicitly prepared active run is writable.
  // Product services do not use this test-only helper; unknown user processes are untouched.
  const root=path.resolve(__dirname,'../../..'),pointer=path.join(root,'docs','CURRENT_EXECUTION_PACKAGE.json');
  if(fs.existsSync(pointer)){
    const entry=JSON.parse(fs.readFileSync(pointer,'utf8').replace(/^\uFEFF/,''));
    if(entry.enforce_fresh_test_run){
      const packageDir=path.resolve(root,entry.package_dir);
      if(!packageDir.startsWith(path.join(root,'docs')+path.sep))throw new Error('Invalid current execution package');
      const currentFile=path.join(packageDir,'CURRENT_RUN.json');
      if(!fs.existsSync(currentFile))throw new Error('Fresh prepared run required; old evidence is read-only');
      const active=JSON.parse(fs.readFileSync(currentFile,'utf8').replace(/^\uFEFF/,''));
      if(!['PREPARED','RUNNING','REGRESSION_COMPLETED','REGRESSION_FAILED'].includes(active.status) || !active.database || fs.realpathSync(active.database).toLowerCase()!==real.toLowerCase() || active.run_id!==path.basename(path.dirname(real)))throw new Error('Old or completed handoff evidence is read-only; prepare a fresh active run');
    }
  }
}

/**
 * 计算文件 SHA-256 hash
 * @param {string} filePath - 文件路径
 * @returns {string} SHA-256 hex hash
 */
function computeFileHash(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

/**
 * 验证数据库身份（写脚本必须调用）
 * R8修复：计算文件SHA-256 hash验证真实身份，不只检查路径字符串
 * @param {string} dbPath - 数据库路径
 * @param {string} expectedRunId - 预期的 run-id（可选）
 * @returns {object} 库身份信息（含SHA-256 hash）
 * @throws {Error} 验证失败时抛出
 */
function verifyDbIdentity(dbPath, expectedRunId = null) {
  assertNotMainDb(dbPath);
  const resolved = path.resolve(dbPath);
  
  // 检查文件存在
  if (!fs.existsSync(resolved)) {
    throw new Error(`Database file not found: ${resolved}`);
  }
  
  // 获取文件信息
  const stats = fs.statSync(resolved);
  
  // R8修复：计算文件hash验证真实身份
  const fileHash = computeFileHash(resolved);
  
  const identity = {
    path: resolved,
    size: stats.size,
    mtime: stats.mtime.toISOString(),
    sha256: fileHash,
    runId: expectedRunId,
  };
  
  // 验证不是主库（MAIN_DB_PATH 为 null 时无从比对——getWriteContext 已要求显式 DB_PATH）
  if (MAIN_DB_PATH) {
    const main = path.resolve(MAIN_DB_PATH);
    if (resolved.toLowerCase() === main.toLowerCase()) {
      throw new Error('Cannot use main database for write tests');
    }
  }
  
  // 检查run-id目录（如果提供）
  if (expectedRunId) {
    const runDir = path.dirname(resolved);
    const runIdMatch = runDir.includes(expectedRunId);
    if (!runIdMatch) {
      throw new Error(`Database path does not match expected run-id: ${expectedRunId}`);
    }
  }
  
  return identity;
}

/** A write-test preflight, not a redirection wrapper: callers must use these paths. */
function getWriteContext({api=true}={}) {
  const dbPath=getDbPath(true),runId=process.env.RUN_ID;
  if(!runId || !/^[\w-]+$/.test(runId))throw new Error('Explicit valid RUN_ID is required');
  const evidenceDir=path.dirname(fs.realpathSync(dbPath));
  const root=path.resolve(__dirname,'../../..'),allowed=path.join(root,'docs','evidence')+path.sep;
  if(!evidenceDir.toLowerCase().startsWith(allowed.toLowerCase()) || path.basename(evidenceDir)!==runId)throw new Error('Write tests require their own evidence run directory');
  const bootstrap=JSON.parse(fs.readFileSync(path.join(evidenceDir,'bootstrap.json'),'utf8'));
  const profile=require('../../../config/ports.json')[bootstrap.profile];
  if(!profile || !['api','h5','admin'].every(key=>profile[key]===bootstrap.ports?.[key]) || (process.env.V6_PROFILE && process.env.V6_PROFILE!==bootstrap.profile))throw new Error('Explicit fixture profile/port group does not match registration');
  if(bootstrap.run_id!==runId || fs.realpathSync(bootstrap.destination).toLowerCase()!==fs.realpathSync(dbPath).toLowerCase() || bootstrap.consistent_backup!==true)throw new Error('Unknown consistent fixture identity');
  const context={dbPath:fs.realpathSync(dbPath),runId,evidenceDir,apiUrl:api?getApiUrl(true):null};
  if(api){
    if(!process.env.FIXTURE_PROBE_SECRET)throw new Error('An owned fixture probe secret is required');
    const result=require('node:child_process').spawnSync(process.execPath,[path.join(root,'scripts/r13-probe-fixture.cjs')],{env:process.env,encoding:'utf8',timeout:5000,windowsHide:true});
    if(result.status!==0)throw new Error('Actual local fixture service identity could not be verified');
    let actual;try{actual=JSON.parse(result.stdout);}catch{throw new Error('Invalid fixture identity response');}
    if(actual.run_id!==runId || !actual.marker || actual.profile!==bootstrap.profile || actual.port!==Number(new URL(context.apiUrl).port || 80) || fs.realpathSync(actual.db_path).toLowerCase()!==context.dbPath.toLowerCase() || (process.env.TEST_API_PID && actual.pid!==Number(process.env.TEST_API_PID)))throw new Error('Actual service does not match the requested isolated fixture');
    context.identity=actual;
  }
  return context;
}

/**
 * 验证数据库身份是否与预期hash匹配
 * @param {object} identity - verifyDbIdentity 返回的身份对象
 * @param {string} expectedHash - 预期的 SHA-256 hash
 * @returns {boolean}
 */
function verifyIdentityHash(identity, expectedHash) {
  if (!identity || !identity.sha256 || !expectedHash) {
    return false;
  }
  return identity.sha256 === expectedHash;
}

/**
 * 获取只读库路径（允许主库）
 * @returns {string} 数据库绝对路径
 */
function getReadOnlyDbPath() {
  return process.env.DB_PATH || MAIN_DB_PATH;
}

module.exports = {
  getWriteContext,
  MAIN_DB_PATH,
  getApiUrl,
  getDbPath,
  assertNotMainDb,
  getReadOnlyDbPath,
  verifyDbIdentity,
  verifyIdentityHash,
  computeFileHash,
};

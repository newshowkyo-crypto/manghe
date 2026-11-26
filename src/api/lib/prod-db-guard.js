// prod-db-guard.js — 测试脚本主库保护（I02 / LOOP-H）
// e2e/wiring/smoke 在目标库「疑似生产库」时拒跑，防测试数据污染真实库
// 放行条件（当前开发库形态）：member 总数 ≤500 且手机号全部命中测试前缀（18/188/52155）
// 逃生门：I_KNOW_THIS_IS_DEV_DB=1 强制跳过（显式担责）
const TEST_PREFIXES = ['18', '188', '52155'];
const MAX_TEST_MEMBERS = 500;

function isProdLike(db) {
  try {
    const total = db.prepare('SELECT count(*) c FROM member').get().c;
    if (total === 0) return false; // 空库=安全
    if (total > MAX_TEST_MEMBERS) return true;
    const rows = db.prepare('SELECT mobile FROM member').all();
    const foreign = rows.filter((r) => {
      const m = String(r.mobile || '');
      return m && !TEST_PREFIXES.some((p) => m.startsWith(p));
    });
    return foreign.length > 0; // 存在非测试前缀手机号=真实库
  } catch (e) {
    return false; // 表缺失（新库未 init）=安全
  }
}

/** 在脚本入口调用：疑似生产库→打印指引并退出 */
function guard(db, scriptName) {
  if (process.env.I_KNOW_THIS_IS_DEV_DB === '1') return;
  if (isProdLike(db)) {
    console.error(`[${scriptName}] ✘ ejecución rechazada: la base destino parece una base de producción (contiene datos reales de miembros).`);
    console.error(`[${scriptName}]    para pruebas apunta a una base aparte: export MX_DB_PATH=<ruta nueva>`);
    console.error(`[${scriptName}]    si estás seguro de que es una base de desarrollo: export I_KNOW_THIS_IS_DEV_DB=1 y vuelve a ejecutar.`);
    process.exit(1);
  }
}

module.exports = { isProdLike, guard, TEST_PREFIXES, MAX_TEST_MEMBERS };

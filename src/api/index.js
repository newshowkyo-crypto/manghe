// 保存 DB_PATH，防止被 .env 文件覆盖
const savedDbPath = process.env.DB_PATH;

// 加载 .env 文件，但不覆盖已设置的环境变量（如 DB_PATH）
if (process.env.V6_ISOLATED_TEST !== '1') require('dotenv').config({ override: false });

// 恢复 DB_PATH
if (savedDbPath) {
  process.env.DB_PATH = savedDbPath;
}

// 打印实际使用的数据库路径（N55/G-93：显示 lib/db.js 实际解析的 MX_DB_PATH 值，不再打印 DB_PATH 的旧缺省链）
const actualDbPath = require('./lib/db').resolveDbPath(process.env.MX_DB_PATH || process.env.DB_PATH) || '(MX_DB_PATH not set - lib/db will refuse to open any database, G-90)';
console.log('Actual DB path (MX_DB_PATH):', actualDbPath);
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./lib/db');
const authMiddleware = require('./middleware/auth');
const { setSecurityHeaders, createRateLimiter, sanitizeError } = require('./lib/security');

const app = express();
// L13：反代信任边界——默认不信任任何代理链（req.ip = TCP 对端，客户端自声明 XFF 无效）。
// 部署在 nginx/CDN 之后时由 TRUST_PROXY_HOPS 显式声明可信跳数（1=单层 nginx；2=CDN+nginx）：
// Express 按「从右往左」的跳数采信 XFF——只有可信跳写入的条目生效，客户端伪造的链头被丢弃。
// 与 deploy/proxy-mx.conf 配套：nginx 写 $remote_addr 覆盖入站 XFF，链上只有一跳可信条目。
// 未设（缺省）= 信任 0 跳；非法取值（非正整数）按 0 处理并告警。解析规则见 RUNBOOK §3。
const TRUST_PROXY_HOPS = (() => {
  const raw = process.env.TRUST_PROXY_HOPS;
  if (!raw) return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) { console.error('[trust-proxy] TRUST_PROXY_HOPS invalid, treating as 0:', raw); return 0; }
  return n;
})();
app.set('trust proxy', TRUST_PROXY_HOPS);
const portProfiles = require('../../config/ports.json');
const portGroup = portProfiles[process.env.V6_PROFILE || 'dev'];
if (!portGroup) throw new Error('Unknown V6_PROFILE');
const PORT = Number(process.env.PORT === undefined ? portGroup.api : process.env.PORT);
if(!Number.isInteger(PORT) || PORT<0 || PORT>65535)throw new Error('Invalid API port');
const isProd = process.env.NODE_ENV === 'production';
// N55（G-93）：启动日志开头打印非生产提示 / 生产四项自检（不设逃生门）。
// 既有 L03 检查并入 prod-startup-check（判定不变：MX_PSP_SECRET 不安全即拒）。
if (isProd) {
  const post = require('./lib/prod-startup-check');
  // 第一段（不需要库连接）：第 1 项除「库已初始化」外的全部 + 第 2 项模拟通道
  const failures = post.checkSecrets(process.env, null)
    .map((r) => ({ id: 'secrets', reason: r }))
    .concat(post.checkMockChannels().map((r) => ({ id: 'mock', reason: r })));
  if (failures.length) {
    console.error('[FATAL] NODE_ENV=production 启动自检未通过（不设逃生门，G-93）——逐项如下，全部修复后重启：');
    for (const f of failures) console.error('  [' + f.id + '] ' + f.reason);
    process.exit(1);
  }
} else {
  console.log(require('./lib/prod-startup-check').nonProdNoticeLine(process.env));
}

// 安全响应头
app.use((req, res, next) => {
  setSecurityHeaders(res);
  next();
});

// CORS 配置（G-78，N55 重写）：
// 不带 Origin 的请求不是跨域请求——一律放行且不注入任何跨域响应头（浏览器对同源 GET 不带 Origin；
// 地址栏直达的短链、分享页与服务端回调也不带。旧实现按「无来源开关」拒掉这一切（生产取值下整页 500）——该开关已废止。
// 带 Origin 的才做白名单：在名单内放行（允许凭证），不在名单内拒绝；通配 * 不与凭证同时生效。
// 旧的「无来源开关」废止：代码不再读取它（RUNBOOK §1 与测试已同步）——检索本文件不得再出现该变量名。
// O11 修复：defaultOrigins 必须包含「实际监听端口」的 localhost/127.0.0.1 形态——
// 旧实现只算 portGroup.api（profile 静态端口 3000）：PORT 覆盖（audit/r6/r15 等 profile、
// 动态端口 smoke、未来生产换端口）时同源 Origin 落在白名单外，被自家 CORS 拒成 500。
const defaultOrigins = Array.from(new Set([
  `http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`,
  `http://localhost:${portGroup.api}`, `http://127.0.0.1:${portGroup.api}`,
  `http://localhost:${portGroup.h5}`, `http://127.0.0.1:${portGroup.h5}`,
  `http://localhost:${portGroup.admin}`, `http://127.0.0.1:${portGroup.admin}`,
])).join(',');
// O11 修复（续）：显式 CORS_ORIGIN 优先，但「实际监听端口的同源形态」永远并入——
// 环境配置名单过时（.env 固定 3000/5173/5174，而 PORT 换了）不能把同源请求拒成 500；
// 其余 Origin 的准入边界仍以显式名单为准（本 union 只加 PORT 自身的 localhost/127.0.0.1）。
const allowedOrigins = Array.from(new Set([
  ...defaultOrigins.split(',').map((s) => s.trim()).filter(Boolean),
  ...(process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  `http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`,
]));
// 服务端到服务端端点（PSP 回调 / S2S postback）不受浏览器 CORS 约束：
// 真实供应商回调不携带 Origin，凭 HMAC 验签保护（J14/J09）。
const SERVER_TO_SERVER_PREFIXES = ['/api/callback/', '/s2s/', '/api/share/']; // N39：分享页给抓取工具（不带 Origin）读，同回调走豁免
const corsDecision = require('./lib/prod-startup-check').corsDecision;
app.use(cors((req, callback) => {
  const d = corsDecision(req.headers && req.headers.origin, req.url, { allowedOrigins, serverToServerPrefixes: SERVER_TO_SERVER_PREFIXES });
  if (!d.allow) {
    console.error('[CORS] rejected origin=', JSON.stringify(req.headers && req.headers.origin), 'url=', req.url, 'allowed=', JSON.stringify(allowedOrigins));
    return callback(new Error('Not allowed by CORS'));
  }
  if (!d.headers) return callback(null, { origin: false }); // 放行但不注入任何 CORS 头
  const opts = { origin: d.headers['access-control-allow-origin'], credentials: d.headers['access-control-allow-credentials'] === 'true' };
  return callback(null, opts);
}));

// 速率限制（开发环境放宽，生产环境严格；RATE_LIMIT_WINDOW_MS/RATE_LIMIT_MAX 环境变量可覆盖，L14）
const rateLimitMax = process.env.RATE_LIMIT_MAX ? Number(process.env.RATE_LIMIT_MAX) : (isProd ? 100 : 1000);
const rateLimitWindow = process.env.RATE_LIMIT_WINDOW_MS ? Number(process.env.RATE_LIMIT_WINDOW_MS) : 60000;
app.use(createRateLimiter(rateLimitWindow, rateLimitMax));

// GeoIP 简版中间件（K21：region-policy/channels/prizes 消费 req.geoCountry）
app.use(require('./services/fx-sync').geoip);
app.use(express.json({ limit: '10mb', verify: (req, res, buf) => {
  // MX PSP 回调 HMAC 需原始字节（J14）：仅对回调路径保留 rawBody，避免二次 parse 拿不到流
  if (req.url && req.url.startsWith('/api/callback/')) req.rawBody = buf;
} }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 初始化数据库
db.init();
// G-93 第 3/4 项与「库已初始化」判定需要库连接——生产环境在 db.init 之后补跑（第 1/2 项已在上方拦截）
if (isProd) {
  const post = require('./lib/prod-startup-check');
  const late = []
    .concat(post.checkAdminPassword(db.getDB()))
    .concat(post.checkNotDevDb(db.getDB()));
  if (late.length) {
    console.error('[FATAL] NODE_ENV=production 启动自检（库相关项）未通过——逐项如下：');
    for (const f of late) console.error('  ' + f);
    db.close();
    process.exit(1);
  }
}
require('./lib/session-state').ensureSchema(db.getDB());
const welfareRooms=require('./lib/welfare-room');
welfareRooms.ensureSchema(db.getDB());
const welfareSettlementTimer=setInterval(()=>{
  for(const room of db.getDB().prepare("SELECT id FROM welfare_room WHERE status=1 AND draw_at IS NOT NULL AND draw_at<=? LIMIT 100").all(new Date().toISOString())){
    try{welfareRooms.settle(db.getDB(),room.id);}catch(error){console.error('[welfare-settlement]',error.code || 'STORAGE_ERROR');}
  }
},30000);
welfareSettlementTimer.unref();

// 本地素材（采集自目标站的图片，本地化存储）
const ASSETS_DIR = path.join(__dirname, '../../assets');
// U03（LOOP-U）：部分历史素材「内容真型 ≠ 扩展名」（.webp 扩名装 JPEG/PNG/SVG 字节）。express.static
// 按扩展名发 Content-Type，浏览器按声明解码失败 → 破图。这里读文件头 12 字节 sniff 真型并覆盖
// Content-Type（真型命中图片族才覆盖；判不出按扩展名原样）。幂等、零文件改名、零 DB 变更。
const assetMimeFromMagic = require('./lib/asset-mime');
app.use('/assets', express.static(ASSETS_DIR, {
  maxAge: '30d',
  immutable: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.svg')) res.setHeader('Cache-Control', 'public, max-age=604800');
    try {
      const buf = Buffer.alloc(12);
      const fd = require('fs').openSync(filePath, 'r');
      require('fs').readSync(fd, buf, 0, 12, 0);
      require('fs').closeSync(fd);
      const real = assetMimeFromMagic(buf);
      if (real) res.setHeader('Content-Type', real);
    } catch { /* 读不了就按扩展名 */ }
  },
}));

// R6-P2-03: 上传文件访问（带权限控制）
const UPLOADS_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
app.use('/uploads', express.static(UPLOADS_DIR, {
  maxAge: '1d',
  setHeaders(res, filePath) {
    // 禁止执行上传的文件
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
}));

// 原版 API 适配层（/api/<controller>/<action> 协议）
app.use('/api', require('./routes/original'));

// 路由
app.use('/api/auth', require('./routes/auth'));
app.use('/api/login', require('./routes/login'));
app.use('/api/member', authMiddleware, require('./routes/member'));
app.use('/api/member', authMiddleware, require('./routes/member-ext'));
app.use('/api/address', authMiddleware, require('./routes/address'));
app.use('/api/box', require('./routes/box'));
app.use('/api/blind_box', require('./routes/blind_box'));
app.use('/api/order', authMiddleware, require('./routes/order'));
app.use('/api/order', authMiddleware, require('./routes/order-ext'));
// R15-P1-02: 回调端点（签名验证，无需用户登录）
app.use('/api/callback', require('./routes/callback'));
app.use('/api/goods', require('./routes/goods'));
app.use('/api/config', require('./routes/config'));
app.use('/api/common', require('./routes/common'));
app.use('/api/exchange', authMiddleware, require('./routes/order-ext'));
app.use('/api/task', authMiddleware, require('./routes/task'));
// R4-P1-01: 所有写业务入口统一鉴权
app.use('/api/complaint_api', authMiddleware, require('./routes/complaint_api'));
app.use('/api/integral_points_coupon', authMiddleware, require('./routes/integral_points_coupon'));
app.use('/api/integral_points_goods', authMiddleware, require('./routes/integral_points_goods'));
app.use('/api/prizeRecord', authMiddleware, require('./routes/prizeRecord'));
app.use('/api/prize_record', authMiddleware, require('./routes/prize_record'));
app.use('/api/welfare_pool', require('./routes/welfare_pool'));
app.use('/api/welfare_room', require('./routes/welfare_room'));
app.use('/api/welfare', authMiddleware, require('./routes/welfare'));
app.use('/api/Rank', require('./routes/rank'));
app.use('/api/ranking', require('./routes/ranking'));
app.use('/api/pay', authMiddleware, require('./routes/pay'));
app.use('/api/red_packet', authMiddleware, require('./routes/red_packet'));
app.use('/api/operations', authMiddleware, require('./routes/operations'));
app.use('/api/upload', authMiddleware, require('./routes/upload'));
app.use('/api/lord_record', require('./routes/lord_record'));
app.use('/api/Identity', authMiddleware, require('./routes/Identity'));
app.use('/api/compliance', authMiddleware, require('./routes/compliance'));
app.use('/api/fair', require('./routes/fair'));
app.use('/api/pay/mx', authMiddleware, require('./routes/pay-mx'));  // MX 支付（J13）
const mxCallback = require('./routes/callback-mx');
app.use(mxCallback);  // MX 回调（J14）
mxCallback.setupJobs(require('./lib/db').getDB()); // MX 过期 + OXXO 挽留 job（J14/L08；此前过期 job 未接线，一并修复）
app.use(require('./routes/callback-dlocal'));  // dLocal 多国回调（E07；rawBody 前缀已覆盖 /api/callback/）
app.use(require('./routes/callback-payout'));  // 出金代付通道回执（generic；026 编排）
app.use(require('./routes/callback-3pl'));  // 3PL 回调与轮询
app.use(require('./routes/recycle-mx'));  // MX 回购（J16）
app.use(require('./routes/cashout'));  // MX 出金（J17）
app.use(require('./routes/shipping-mx'));  // MX 履约（J19）
app.use(require('./routes/pwa-reward'));  // PWA 安装奖励（J23）
app.use(require('./routes/popup-config'));  // 注册前弹窗配置（J25）
app.use('/api/share', require('./routes/share'));  // 盒子分享页（N39，G-75；无鉴权只读，CORS 豁免见 :58）
app.use(require('./routes/campaign'));  // 用户侧活动（J27；路由内全路径，勿加前缀——K05 修复双重挂载 404）
app.use(require('./routes/digital-redeem'));  // 数字品发码（J20）
app.use(require('./routes/battle'));  // Battles/PVP（K07/K09）
app.use(require('./routes/upgrade'));  // Upgrade 升级器（K08）
app.use(require('./routes/push'));  // 推送订阅（K11）
app.use(require('./routes/battle-royale'));  // 大逃杀 BR（K15/M22-A）
app.use(require('./routes/track'));  // 短链 /s/:slug 与落地归因（J08）

// 后台路由
app.use('/admin', require('./routes/admin'));
app.use('/admin', require('./routes/admin-mx'));  // MX 后台+EV保存守卫（J18，先于 admin-crud）
app.use('/admin', require('./routes/admin-campaign'));  // MX 活动后台（J29）
app.use('/admin', require('./routes/admin-agency'));  // MX 裂变后台（J29）
app.use('/admin', require('./routes/admin-track'));  // MX track 后台（J30）
app.use('/admin', require('./routes/admin-risk-mx'));  // MX 风控（K13）
app.use('/admin', require('./routes/admin-creative'));  // 素材生成（K12/M20+M22）
app.use('/admin', require('./routes/admin-config-center'));  // 配置中心（LOOP-P P03；先于 admin-crud）
app.use('/admin', require('./routes/admin-infra'));  // 基础设施运营中心（LOOP-Q Q13/Q18）
app.use('/admin', require('./routes/admin-assets'));  // LOOP-U：素材库与上架阻断面板（U08/U12）
app.use('/admin', require('./routes/goods-msrp'));  // LOOP-U：奖品估值/来源专用更新（U09，同事务同步槽位面值）
app.use('/admin', require('./routes/admin-crud'));
app.use('/admin', require('./routes/admin-operations'));
// 注意：upload.js 是 H5 端上传路由，后台上传功能在 admin-crud.js 中实现

// Admin image uploads use the same decoder and directory, with explicit resource/action authorization.
app.use('/admin/upload', require('./middleware/admin-auth').adminAuth, (req,res,next)=>{
  req.params.table='upload_file';
  require('./middleware/admin-auth').requirePermission('create')(req,res,next);
},require('./routes/upload'));

// ROAS 心跳 job（J31：每小时扫 T+1h/24h/72h/168h 到点窗口）
if (process.env.MX_ROAS_HEARTBEAT !== 'off') {
  require('./services/capi/roas-heartbeat').start(db.getDB());
}
// 追回序列（K11：每小时扫，MOCK 落日志）
if (process.env.MX_RECALL !== 'off') {
  const recallDb = db.getDB();
  const recallTimer = setInterval(() => { require('./lib/recall-sequence').sweep(recallDb).catch((e) => console.error('[recall]', e.message)); }, 3600000);
  recallTimer.unref && recallTimer.unref();
}
// 汇率同步（K21：每小时刷 MXN→USD，MOCK 写静态）
if (process.env.MX_FX_SYNC !== 'off') {
  require('./services/fx-sync').fx.start(db.getDB());
}
// 闪电窗推送（K16：每 5 分钟查窗开→push 订阅者）
if (process.env.MX_FLASH_NOTIFY !== 'off') {
  const flashDb = db.getDB();
  const flashTimer = setInterval(() => { require('./lib/campaigns/flash-window').sweepNotify(flashDb).catch((e) => console.error('[flash]', e.message)); }, 300000);
  flashTimer.unref && flashTimer.unref();
}
// 分渠道 CPA 守门（J32：每小时扫，超阈值自动暂停链接）
if (process.env.MX_CHANNEL_GUARD !== 'off') {
  const guardDb = db.getDB();
  const guardTimer = setInterval(() => { require('./lib/channel-guard').run(guardDb).catch((e) => console.error('[channel-guard]', e.message)); }, 3600000);
  guardTimer.unref && guardTimer.unref();
}
// 佣金解冻（D05：每 10 分钟扫 frozen 到期 → wallet.credit 入 balance 不可提池）
if (process.env.MX_COMMISSION_UNLOCK !== 'off') {
  const commissionDb = db.getDB();
  const commissionTimer = setInterval(() => {
    try { const r = require('./lib/agency').unlockDue(commissionDb); if (r.settled) console.log('[commission-unlock] settled:', r.settled, 'credited:', r.credited); }
    catch (e) { console.error('[commission-unlock]', e.message); }
  }, 600000);
  commissionTimer.unref && commissionTimer.unref();
}

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// Available only on an explicitly owned loopback test instance, never in production.
if(process.env.V6_ISOLATED_TEST==='1' && process.env.NODE_ENV==='test' && process.env.HOST==='127.0.0.1' && process.env.FIXTURE_PROBE_SECRET){
  app.get('/__fixture/identity',(req,res)=>{
    const supplied=req.get('X-Fixture-Probe'),expected=process.env.FIXTURE_PROBE_SECRET;
    if(typeof supplied!=='string' || Buffer.byteLength(supplied)!==Buffer.byteLength(expected) || !require('crypto').timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return res.status(403).json({code:403});
    let marker=null;
    try{marker=db.getDB().prepare('SELECT marker FROM r13_fixture_identity WHERE run_id=?').get(process.env.RUN_ID)?.marker || null;}catch{}
    return res.json({pid:process.pid,run_id:process.env.RUN_ID,profile:process.env.V6_PROFILE,port:req.socket.localPort,db_path:require('fs').realpathSync(db.dbPath),marker});
  });
}
// L13：req.ip 探针（仅隔离测试实例；非生产）——反代信任边界行为测试读它
if (process.env.V6_ISOLATED_TEST === '1' && !isProd) {
  app.get('/__test/ip', (req, res) => res.json({ ip: req.ip }));
}

// R6-P2-03: 生产环境禁用调试路由
if (!isProd) {
  // DEBUG: 测试 member-ext 是否加载
  app.get('/debug/routes', (req, res) => {
    const memberExt = require('./routes/member-ext');
    const routes = memberExt.stack.filter(r => r.route).map(r => ({
      path: r.route.path,
      methods: Object.keys(r.route.methods)
    }));
    res.json({ routes: routes.slice(0, 20) });
  });

  // DEBUG: 直接测试地址列表
  app.get('/debug/address-list', authMiddleware, (req, res) => {
    const db = require('./lib/db').getDB();
    const memberId = req.user.id;
    const addresses = db.prepare('SELECT * FROM member_address WHERE member_id = ? ORDER BY is_default DESC, id DESC').all(memberId);
    res.json({ code: 200, msg: 'success', data: addresses });
  });
} else {
  // 生产环境返回 404
  app.get('/debug/routes', (req, res) => {
    res.status(404).json({ code: 404, msg: 'Not Found' });
  });
  app.get('/debug/address-list', (req, res) => {
    res.status(404).json({ code: 404, msg: 'Not Found' });
  });
}

// 停机探针（仅隔离测试实例）：触发同一 shutdown 全路径——停止接新、排空、关库、exit 0。
// 必须在 404 处理器之前注册（404 是兜底 app.use）。
if (process.env.V6_ISOLATED_TEST === '1' && !isProd) {
  app.get('/__test/shutdown', () => shutdown('TEST-PROBE'));
}

// L11 readiness 探针（/ready）：迁移台账、库可写、库初始化、provider 模拟态逐项检查（生产下模拟态→503）。
// liveness 走上方 /health（无外部依赖）。两者都必须在 404 兜底之前。
app.use(require('./routes/health'));

// L68（G-100a）：/metrics——默认 404 不暴露；METRICS_TOKEN 设置且 ?token= 匹配才输出（404 兜底之前）。
app.use(require('./observability/metrics-router'));

// 404（L67/G-99：统一 envelope——code/msg/data/request_id）
app.use((req, res) => {
  res.status(404).json(require('./lib/security').errorBody(new Error('Not Found'), 404, req));
});

// 错误处理（脱敏）
app.use((err, req, res, next) => {
  // R6-P2-03: 日志脱敏 - 生产环境不记录详细错误
  if (isProd) {
    console.error('Error:', err.message || 'Unknown error');
  } else {
    console.error('Error:', err);
  }
  const status = err.status || 500;
  res.status(status).json(require('./lib/security').errorBody(err, status, req));
});

// P0 修复（总审查实测）：Windows 下未显式 HOST 时 Node 监听 :: 导致 127.0.0.1（vite proxy）被拒 502
// —— dev 链路从未通过。默认 0.0.0.0（IPv4 wildcard），生产可用 HOST env 覆盖。
const server=app.listen(PORT, process.env.HOST || '0.0.0.0', (error) => {
  // Express 5 passes listen errors to this callback. Never print readiness on EADDRINUSE.
  if(error){console.error('API_LISTEN_ERROR',error.code || 'LISTEN_FAILED');db.close();process.exit(1);}
  console.log('RUNTIME_IDENTITY ' + JSON.stringify({ pid:process.pid,run_id:process.env.RUN_ID || null,
    profile:process.env.V6_PROFILE || 'dev',port:server.address().port,db_path:require('fs').realpathSync(db.dbPath) }));
  require('./routes/callback-3pl').startJobs(db.getDB());
  console.log(`V6MAX API Server running on http://localhost:${PORT}`);
  console.log(`Database: ${require('fs').realpathSync(db.dbPath)}`);
});

// L10 优雅停机：SIGTERM/SIGINT → 停止接新请求 → 排空在途请求（有上限）→ 关 SQLite（WAL checkpoint）→ 0 退出。
// - 防重入：首个信号后的重复信号只缩短等待（第二次 SIGTERM 立即强退，进程管理器用它兜底）。
// - 排空上限 SHUTDOWN_TIMEOUT_MS（缺省 10s）：容器/K8s 的 grace period 对齐；超时视为有请求挂死，强退。
// - in-flight 计数：请求进入 +1、res finish +1=0 时提前完成排空（不必干等超时）。
// - WAL sidecar：better-sqlite3 的 db.close() 对 WAL 库做 checkpoint 并删除 -wal/-shm——端口与文件都干净后进程才退出。
// - Windows 测试触发：非生产 + V6_ISOLATED_TEST=1 挂 /__test/shutdown 探针（同一 shutdown() 全路径；
//   OS 信号在 Windows 子进程上不可靠派发，Linux/容器走真实 SIGTERM，行为由 L76 矩阵复核）。
const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS || 10000);
let shuttingDown = false;
let inflight = 0;
app.use((req, res, next) => {
  if (shuttingDown) {
    // 排空开始后拒绝新请求（503 + Retry-After），在途的继续
    res.setHeader('Retry-After', '5');
    return res.status(503).json({ code: 503, msg: 'Servidor en apagado. Intenta de nuevo en unos segundos.' });
  }
  inflight++;
  res.on('finish', () => { inflight = Math.max(0, inflight - 1); if (shuttingDown && inflight === 0) drainDone(); });
  next();
});
let drainTimer = null;
function finishShutdown() {
  try { db.close(); } catch (e) { console.error('[shutdown] db.close:', e.message); }
  process.exit(0);
}
function drainDone() {
  if (drainTimer) { clearTimeout(drainTimer); drainTimer = null; }
  console.log('[shutdown] 排空完成，关闭数据库');
  finishShutdown();
}
function shutdown(signal) {
  if (shuttingDown) {
    // 二次信号：立即强退（不再等排空；数据一致性由 SQLite 单事务性保证，不会留下半写事务）
    console.log('[shutdown] 收到第二次 ' + signal + '——立即退出');
    finishShutdown();
    return;
  }
  shuttingDown = true;
  console.log('[shutdown] 收到 ' + signal + '——停止接新请求，排空在途 ' + inflight + ' 个（上限 ' + SHUTDOWN_TIMEOUT_MS + 'ms）');
  // keep-alive 空闲连接不阻塞排空（server.close 默认等全部连接，包括 idle——必须主动关掉它们）
  if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  server.close(() => { if (inflight === 0) drainDone(); }); // 停止接受新连接；在途请求继续
  drainTimer = setTimeout(() => {
    if (inflight === 0) return drainDone();
    console.log('[shutdown] 排空超时（在途 ' + inflight + '）——强制退出');
    finishShutdown();
  }, SHUTDOWN_TIMEOUT_MS);
  // 顽固进程由进程管理器以 SIGKILL 兜底（这里不再捕获后续信号）
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));


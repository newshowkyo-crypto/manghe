// 保存 DB_PATH，防止被 .env 文件覆盖
const savedDbPath = process.env.DB_PATH;

// 加载 .env 文件，但不覆盖已设置的环境变量（如 DB_PATH）
if (process.env.V6_ISOLATED_TEST !== '1') require('dotenv').config({ override: false });

// 恢复 DB_PATH
if (savedDbPath) {
  process.env.DB_PATH = savedDbPath;
}

// 调试：打印 DB_PATH
console.log('DB_PATH after dotenv:', process.env.DB_PATH);

// 打印实际使用的数据库路径
const actualDbPath = require('path').resolve(__dirname, '../..', process.env.DB_PATH || 'database/v6max.db');
console.log('Actual DB path:', actualDbPath);
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./lib/db');
const authMiddleware = require('./middleware/auth');
const { setSecurityHeaders, createRateLimiter, sanitizeError } = require('./lib/security');

const app = express();
const portProfiles = require('../../config/ports.json');
const portGroup = portProfiles[process.env.V6_PROFILE || 'dev'];
if (!portGroup) throw new Error('Unknown V6_PROFILE');
const PORT = Number(process.env.PORT === undefined ? portGroup.api : process.env.PORT);
if(!Number.isInteger(PORT) || PORT<0 || PORT>65535)throw new Error('Invalid API port');
const isProd = process.env.NODE_ENV === 'production';
// L03：启动自检——生产环境回调验签密钥不安全 → FATAL 拒绝启动（宁可起不来也不裸奔收回调）
// 逃生门 ALLOW_MOCK_IN_PROD=1（预发联调）放行启动，commercial-readiness 会对此亮 ✘（L09）
if (isProd && !require('./lib/mock-guard').mockAllowedInProd() && require('./lib/mock-guard').pspSecretUnsafe()) {
  console.error('[FATAL] NODE_ENV=production 但 MX_PSP_SECRET 未配置/为 dev 默认值/不足 32 位；配置 ≥32 位强随机密钥后重启');
  process.exit(1);
}

// 安全响应头
app.use((req, res, next) => {
  setSecurityHeaders(res);
  next();
});

// CORS 配置（限制来源）
// R22-P1-02: 原实现 `if (!origin || allowedOrigins.includes(origin))` 会放行所有
// 无 Origin 头的请求（curl / 移动端 / 服务端），而 credentials:true 又允许携带凭证，
// 等于完全绕过白名单。现改为：显式配置 CORS_ALLOW_NO_ORIGIN=true 才放行无来源请求，
// 且 wildcard(*) 不再与 credentials 同时生效（浏览器会拒绝该组合）。
// P0 修复（总审查实测）：Vite dev proxy 转发浏览器请求时会把 Origin 改写为 target（http://127.0.0.1:3000）
// 导致 CORS 拒绝 → H5 dev 全接口 500。把 API 自身 origin 一并加入 dev 白名单（生产同域反代不受影响）。
const defaultOrigins = [portGroup.h5, portGroup.admin, `http://127.0.0.1:${portGroup.api}`, `http://localhost:${portGroup.api}`].flatMap(port => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]).join(',');
const allowedOrigins = (process.env.CORS_ORIGIN || defaultOrigins).split(',').map(s => s.trim()).filter(Boolean);
const allowNoOrigin = process.env.CORS_ALLOW_NO_ORIGIN === 'true';
const allowAnyOrigin = allowedOrigins.includes('*');
// 服务端到服务端端点（PSP 回调 / S2S postback）不受浏览器 CORS 约束：
// 真实供应商回调不携带 Origin，凭 HMAC 验签保护（J14/J09）；浏览器 CORS 白名单照常生效。
const SERVER_TO_SERVER_PREFIXES = ['/api/callback/', '/s2s/', '/api/share/']; // N39：分享页给抓取工具（不带 Origin）读，同回调走豁免
app.use(cors((req, callback) => {
  // 服务端路径：origin:false = 不注入 CORS 头并放行（非浏览器调用本不需要 CORS 头）
  if (SERVER_TO_SERVER_PREFIXES.some((p) => (req.url || '').startsWith(p))) {
    return callback(null, { origin: false });
  }
  const origin = req.headers && req.headers.origin;
  // wildcard 场景：不返回具体来源，避免与 credentials 冲突
  if (allowAnyOrigin) return callback(null, { origin: true, credentials: false });
  if (origin && allowedOrigins.includes(origin)) return callback(null, { origin, credentials: true });
  // 无来源请求仅在显式开启时放行（移动端/服务端直连场景）
  if (!origin && allowNoOrigin) return callback(null, { origin: false });
  console.error('[CORS-DEBUG] rejected origin=', JSON.stringify(origin), 'url=', req.url, 'allowed=', JSON.stringify(allowedOrigins));
  return callback(new Error('Not allowed by CORS'));
}));

// 速率限制（开发环境放宽，生产环境严格）
const rateLimitMax = isProd ? 100 : 1000;
app.use(createRateLimiter(60000, rateLimitMax));

// GeoIP 简版中间件（K21：region-policy/channels/prizes 消费 req.geoCountry）
app.use(require('./services/fx-sync').geoip);
app.use(express.json({ limit: '10mb', verify: (req, res, buf) => {
  // MX PSP 回调 HMAC 需原始字节（J14）：仅对回调路径保留 rawBody，避免二次 parse 拿不到流
  if (req.url && req.url.startsWith('/api/callback/')) req.rawBody = buf;
} }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 初始化数据库
db.init();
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
app.use('/assets', express.static(ASSETS_DIR, {
  maxAge: '30d',
  immutable: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.svg')) res.setHeader('Cache-Control', 'public, max-age=604800');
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

// 404
app.use((req, res) => {
  res.status(404).json({ code: 404, msg: 'Not Found' });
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
  const message = sanitizeError(err, isProd);
  res.status(status).json({
    code: status,
    msg: message
  });
});

// P0 修复（总审查实测）：Windows 下未显式 HOST 时 Node 监听 :: 导致 127.0.0.1（vite proxy）被拒 502
// —— dev 链路从未通过。默认 0.0.0.0（IPv4 wildcard），生产可用 HOST env 覆盖。
const server=app.listen(PORT, process.env.HOST || '0.0.0.0', (error) => {
  // Express 5 passes listen errors to this callback. Never print readiness on EADDRINUSE.
  if(error){console.error('API_LISTEN_ERROR',error.code || 'LISTEN_FAILED');db.close();process.exit(1);}
  console.log('RUNTIME_IDENTITY ' + JSON.stringify({ pid:process.pid,run_id:process.env.RUN_ID || null,
    profile:process.env.V6_PROFILE || 'dev',port:server.address().port,db_path:require('fs').realpathSync(db.dbPath) }));
  console.log(`V6MAX API Server running on http://localhost:${PORT}`);
  console.log(`Database: ${process.env.DB_PATH || '../../database/v6max.db'}`);
});

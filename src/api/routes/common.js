/**
 * 原版 H5 Common API 路由
 * 基于 spec/api/h5_real_endpoints.md 实现
 * 覆盖 common 组全部 75 个端点
 */
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const tower = require('../lib/gameplay-tower');
const lord = require('../lib/gameplay-lord');
const ring = require('../lib/gameplay-ring');

const router = express.Router();
tower.ensureSchema(getDB());
lord.ensureSchema(getDB());
ring.ensureSchema(getDB());

function handle(action){return(req,res)=>{try{return res.json({code:200,msg:'success',data:action(req)});}catch(error){if(!error.businessCode)console.error('[common]',error.code||'STORAGE_ERROR');return res.json({code:error.businessCode||500,msg:error.businessCode?error.message:'Error en la operación. Intenta de nuevo.',data:null});}};}

// ==================== 广告 ====================
router.get('/get_advert', (req, res) => {
  const { type } = req.query;
  const db = getDB();
  let adverts;
  if (type !== undefined && type !== '') {
    adverts = db.prepare('SELECT * FROM advert WHERE position = ? AND status = 1').all(type);
  } else {
    adverts = db.prepare('SELECT * FROM advert WHERE status = 1').all();
  }
  res.json({ code: 200, msg: 'success', data: adverts });
});

// ==================== 协议 ====================
// N29/N31/G-62：合规文档读取（五个单篇标识 + 两个家族；name 为 type 的别名，兼容旧调用方）。
// 每个响应经 renderText 占位符渲染（G-65：配置改了文档自动跟着变）
const legalDocs = require('../lib/legal-docs');
router.get('/get_agreement', (req, res) => {
  const { type, name, group } = req.query;
  const db = getDB();
  if (group === 'faq') return res.json({ code: 200, msg: 'success', data: legalDocs.listFaq(db) });
  if (group === 'campaign_rules') {
    const { items, missing } = legalDocs.listCampaignRules(db);
    return res.json({ code: 200, msg: 'success', data: items, missing });
  }
  if (group !== undefined && group !== 'docs') {
    return res.json({ code: 200, msg: 'success', data: [] });
  }
  const key = type || name;
  if (key) {
    const doc = legalDocs.getDoc(db, String(key));
    if (!doc) return res.json({ code: 404, msg: 'El documento no existe.', data: null });
    return res.json({ code: 200, msg: 'success', data: { type: doc.type, title: legalDocs.renderText(db, doc.title), content: legalDocs.renderText(db, doc.content), updated_at: doc.updated_at } });
  }
  res.json({ code: 200, msg: 'success', data: legalDocs.listDocs(db) });
});

// ==================== 盲盒 ====================
router.get('/get_blind_box_by_type', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const { type } = req.query;
  const db = getDB();
  let boxes;
  if (type === undefined || type === '') {
    boxes = db.prepare('SELECT * FROM blind_box WHERE status = 1').all();
  } else {
    boxes = db.prepare('SELECT * FROM blind_box WHERE type = ? AND status = 1').all(type);
  }
  res.json({ code: 200, msg: 'success', data: boxes });
});

router.get('/get_blind_box_goods', (req, res) => {
  const { blind_box_id } = req.query;
  const db = getDB();
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(blind_box_id);
  res.json({ code: 200, msg: 'success', data: goods });
});

router.get('/get_blind_box_odds', (req, res) => {
  const { blind_box_id } = req.query;
  const db = getDB();
  const box = db.prepare('SELECT odds_group_id FROM blind_box WHERE id = ?').get(blind_box_id);
  if (!box || !box.odds_group_id) {
    return res.json({ code: 404, msg: 'La caja misteriosa no existe o no tiene grupo de probabilidades.', data: null });
  }
  // R4-P1-06: odds_item 表实际列是 group_id，不是 odds_group_id
  const odds = db.prepare('SELECT * FROM odds_item WHERE group_id = ?').all(box.odds_group_id);
  res.json({ code: 200, msg: 'success', data: odds });
});

router.get('/get_blind_box_of_tower_max', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  // 爬塔盲盒：box_type=6（原 H5 PtIndex 用 box_type=6）
  const box = db.prepare("SELECT * FROM blind_box WHERE status=1 AND (box_type GLOB '[0-9]*' AND CAST(box_type AS REAL)=6) ORDER BY sort DESC, id DESC LIMIT 1").get();
  res.json({ code: 200, msg: 'success', data: box });
});

// ==================== 前台按钮 ====================
router.get('/get_front_buttons', (req, res) => {
  const { scene } = req.query;
  const db = getDB();
  let buttons;
  if (scene) {
    const sceneList = scene.split(',');
    const placeholders = sceneList.map(() => '?').join(',');
    buttons = db.prepare(`SELECT * FROM front_button WHERE key IN (${placeholders}) AND status = 1`).all(...sceneList);
  } else {
    buttons = db.prepare('SELECT * FROM front_button WHERE status = 1').all();
  }
  res.json({ code: 200, msg: 'success', data: buttons });
});

// ==================== 通用配置 ====================
// N49（G-82）：与 /api/config/system 共用白名单（lib/public-config.js）——只出白名单键
router.get('/get_general', (req, res) => {
  const db = getDB();
  const { isPublicConfigKey } = require('../lib/public-config');
  const configs = db.prepare('SELECT * FROM sys_config').all();
  const configMap = {};
  for (const c of configs) {
    if (isPublicConfigKey(c.key)) configMap[c.key] = c.value;
  }
  res.json({ code: 200, msg: 'success', data: configMap });
});

// ==================== 商品 ====================
router.get('/get_goods_info', (req, res) => {
  const { id } = req.query;
  const db = getDB();
  const goods = db.prepare('SELECT * FROM goods WHERE id = ?').get(id);
  if (!goods) {
    return res.json({ code: 404, msg: 'El producto no existe.', data: null });
  }
  res.json({ code: 200, msg: 'success', data: goods });
});

router.post('/get_goods_list', (req, res) => {
  const { category_id, page = 1, limit = 20 } = req.body;
  const db = getDB();
  let goods;
  if (category_id) {
    goods = db.prepare('SELECT * FROM goods WHERE category_id = ? AND status = 1 LIMIT ? OFFSET ?')
      .all(category_id, limit, (page - 1) * limit);
  } else {
    goods = db.prepare('SELECT * FROM goods WHERE status = 1 LIMIT ? OFFSET ?')
      .all(limit, (page - 1) * limit);
  }
  res.json({ code: 200, msg: 'success', data: goods });
});

// R6-P1-02: 支持 GET 方法的商品列表
router.get('/get_goods_list', (req, res) => {
  const { category_id, page = 1, limit = 20 } = req.query;
  const db = getDB();
  let goods;
  if (category_id !== undefined && category_id !== '') {
    goods = db.prepare('SELECT * FROM goods WHERE category_id = ? AND status = 1 LIMIT ? OFFSET ?')
      .all(category_id, limit, (page - 1) * limit);
  } else {
    goods = db.prepare('SELECT * FROM goods WHERE status = 1 LIMIT ? OFFSET ?')
      .all(limit, (page - 1) * limit);
  }
  res.json({ code: 200, msg: 'success', data: goods });
});

router.get('/get_goods_menu', (req, res) => {
  const db = getDB();
  const categories = db.prepare('SELECT * FROM goods_category WHERE status = 1').all();
  res.json({ code: 200, msg: 'success', data: categories });
});

// ==================== 首页配置 ====================
router.get('/get_config', (req, res) => {
  const { type } = req.query;
  const db = getDB();
  // N49（G-82）：同一份白名单——只出 key/value，且仅白名单键
  const { isPublicConfigKey } = require('../lib/public-config');
  let configs;
  if (type) {
    configs = db.prepare('SELECT * FROM sys_config WHERE group_name = ?').all(type);
  } else {
    configs = db.prepare('SELECT * FROM sys_config').all();
  }
  res.json({ code: 200, msg: 'success', data: configs.filter((c) => isPublicConfigKey(c.key)).map((c) => ({ key: c.key, value: c.value })) });
});

router.get('/get_config/recharge', (req, res) => {
  const db = getDB();
  const config = db.prepare("SELECT * FROM sys_config WHERE key = 'recharge_config'").get();
  res.json({ code: 200, msg: 'success', data: config ? JSON.parse(config.value || '[]') : [] });
});

router.get('/get_config/withdrawal', require('../lib/feature-retired').featureRetired); // LOOP-K N01：提现配置随提现链路下线（G-20）

router.get('/get_config/service', (req, res) => {
  const db = getDB();
  const config = db.prepare("SELECT * FROM sys_config WHERE key = 'service_config'").get();
  res.json({ code: 200, msg: 'success', data: config ? JSON.parse(config.value || '{}') : {} });
});

router.get('/get_config/tower', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  // tower_level 实际列名是 level_no（不是 level）
  const levels = db.prepare('SELECT * FROM tower_level ORDER BY level_no ASC').all();
  res.json({ code: 200, msg: 'success', data: levels });
});

// ==================== 热门盲盒 ====================
router.get('/get_hot_blind_box', (req, res) => {
  const db = getDB();
  const boxes = db.prepare('SELECT * FROM blind_box WHERE status = 1 ORDER BY sort ASC, id DESC LIMIT 10').all();
  res.json({ code: 200, msg: 'success', data: boxes });
});

// ==================== 分享 ====================
router.get('/get_my_share', (req, res) => {
  const { share_ma, uid, st, type } = req.query;
  const db = getDB();
  const share = db.prepare('SELECT * FROM short_link WHERE code = ?').get(share_ma);
  if (!share) {
    return res.json({ code: 404, msg: 'La publicación no existe.', data: null });
  }
  res.json({ code: 200, msg: 'success', data: share });
});

// ==================== 新闻 ====================
router.get('/get_news', (req, res) => {
  const { id } = req.query;
  const db = getDB();
  if (id) {
    const news = db.prepare('SELECT * FROM news WHERE id = ?').get(id);
    if (!news) {
      return res.json({ code: 404, msg: 'La noticia no existe.', data: null });
    }
    return res.json({ code: 200, msg: 'success', data: news });
  }
  const newsList = db.prepare('SELECT * FROM news ORDER BY created_at DESC LIMIT 20').all();
  res.json({ code: 200, msg: 'success', data: newsList });
});

// ==================== 礼物列表 ====================
router.get('/get_present_list', (req, res) => {
  const { week_day } = req.query;
  const db = getDB();
  
  // welfare_room_goods 表没有 week_day 字段
  // 根据原版行为，返回空列表或所有礼物
  let presents = [];
  try {
    // 尝试查询 welfare_room_goods 表（如果没有 week_day 字段则返回所有）
    presents = db.prepare('SELECT * FROM welfare_room_goods').all();
  } catch (e) {
    // 如果表不存在或查询失败，返回空列表
    presents = [];
  }
  
  res.json({ code: 200, msg: 'success', data: presents });
});

// ==================== PX 盲盒详情（擂台） ====================
router.get('/get_pxbox_detail', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>ring.getDetail(getDB(), req.query.id, req.query.type)));

// ==================== 银行列表（LOOP-K N01：随上游提现链路下线，G-20） ====================
router.get('/get_sys_bank', require('../lib/feature-retired').featureRetired);

// ==================== 用户任务 ====================
router.get('/get_user_tasks', (req, res) => {
  const memberId = req.user ? req.user.id : null;
  const db = getDB();
  const tasks = db.prepare('SELECT * FROM task WHERE status = 1 ORDER BY sort ASC').all();
  let userTasks = [];
  if (memberId) {
    userTasks = db.prepare('SELECT * FROM member_task WHERE member_id = ?').all(memberId);
  }
  res.json({ code: 200, msg: 'success', data: { tasks, user_tasks: userTasks } });
});

// ==================== Pata 配置（爬塔） ====================
router.get('/pata_config', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>tower.getConfigDetail(getDB(), req.user?.id ?? null, req.query.blind_box_id ?? req.query.box_id ?? null)));

// ==================== Pata 等级详情（爬塔） ====================
router.get('/pata_level_detail', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>tower.getLevelDetail(getDB(), req.query.level)));

// ==================== 塔排行（爬塔） ====================
router.get('/towerRank', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>tower.getRank(getDB())));

// ==================== 爬塔挑战 ====================
router.post('/tower_challenge', authMiddleware, require('../lib/feature-retired').featureRetired); // LOOP-K N02：爬塔写冻结字段，恒 410（G-91 例外）

// ==================== 盲盒来源商品 ====================
router.get('/get_blind_source_box_goods', (req, res) => {
  const { blind_box_id } = req.query;
  const db = getDB();
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(blind_box_id);
  res.json({ code: 200, msg: 'success', data: goods });
});

// ==================== LT 概率（擂台箱号） ====================
router.get('/get_lt_odds', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>ring.getLtOdds(getDB(), req.query.box_id ?? req.query.blind_box_id, req.query.xiang_number)));

// ==================== PK 房间列表（擂台） ====================
router.get('/get_pkhouse_list', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>ring.getPkHouseList(getDB(), req.query.status)));

// ==================== 擂台挑战 ====================
router.post('/ring_challenge', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>ring.challenge(getDB(), req.user.id, req.body.box_id ?? req.body.blind_box_id, req.body.pk_value ?? req.body.pk_integer)));

// ==================== 领主信息 ====================
router.get('/lord_detail', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>lord.getLordDetail(getDB(), req.query.box_id ?? req.query.blind_box_id)));

// ==================== 领主挑战者数量 ====================
router.get('/get_challengers_count', require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>lord.getChallengersCount(getDB(), req.query.blind_box_id ?? req.query.box_id)));

// ==================== 领主领取箱号 ====================
router.post('/lord_acquire', authMiddleware, require('../lib/legacy-gameplay').legacyGameplayGuard, handle(req=>lord.acquireXiang(getDB(), req.user.id, req.body.box_id ?? req.body.blind_box_id, req.body.xiang_number)));

// ==================== 会员等级 ====================
router.get('/get_member_level', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 M7：上游 VIP 等级关闭（G-54）

// ==================== 会员消费等级 ====================
router.get('/get_member_consumption_level', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 M7

// ==================== 商店优惠券信息 ====================
router.get('/get_shop_coupon_info', (req, res) => {
  const { id } = req.query;
  const db = getDB();
  const coupon = db.prepare('SELECT * FROM coupon_template WHERE id = ?').get(id);
  if (!coupon) {
    return res.json({ code: 404, msg: 'El cupón no existe.', data: null });
  }
  res.json({ code: 200, msg: 'success', data: coupon });
});

// ==================== 商店优惠券列表 ====================
router.get('/get_shop_coupons', (req, res) => {
  const db = getDB();
  const coupons = db.prepare('SELECT * FROM coupon_template WHERE status = 1 ORDER BY id DESC').all();
  res.json({ code: 200, msg: 'success', data: coupons });
});

// ==================== 兑换商店优惠券 ====================
router.post('/exchange_shop_coupon', authMiddleware, (req, res) => {
  const { coupon_id } = req.body;
  const memberId = req.user.id;
  const db = getDB();
  
  const coupon = db.prepare('SELECT * FROM coupon_template WHERE id = ? AND status = 1').get(coupon_id);
  if (!coupon) {
    return res.json({ code: 404, msg: 'El cupón no existe o no está disponible.', data: null });
  }
  
const existing = db.prepare('SELECT * FROM member_coupon WHERE member_id = ? AND template_id = ?').get(memberId, coupon_id);
if (existing) {
  return res.json({ code: 400, msg: 'Ya reclamaste este cupón.', data: null });
}

db.prepare('INSERT INTO member_coupon (member_id, template_id, status, obtained_at) VALUES (?, ?, 1, datetime(\'now\'))').run(memberId, coupon_id);
res.json({ code: 200, msg: 'Reclamado correctamente.', data: { coupon_id } });
});

// ==================== 领取优惠券 ====================
router.post('/get_coupon', authMiddleware, (req, res) => {
  const { coupon_id } = req.body;
  const memberId = req.user.id;
  const db = getDB();
  
  const coupon = db.prepare('SELECT * FROM coupon_template WHERE id = ? AND status = 1').get(coupon_id);
  if (!coupon) {
    return res.json({ code: 404, msg: 'El cupón no existe o no está disponible.', data: null });
  }
  
  const existing = db.prepare('SELECT * FROM member_coupon WHERE member_id = ? AND template_id = ?').get(memberId, coupon_id);
  if (existing) {
    return res.json({ code: 400, msg: 'Ya reclamaste este cupón.', data: null });
  }
  
  db.prepare('INSERT INTO member_coupon (member_id, template_id, status, obtained_at) VALUES (?, ?, 1, datetime(\'now\'))').run(memberId, coupon_id);
  res.json({ code: 200, msg: 'Reclamado correctamente.', data: { coupon_id } });
});

module.exports = router;

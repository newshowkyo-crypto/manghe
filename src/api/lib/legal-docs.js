// LOOP-K N29/N31/G-62/G-65：合规文档读取层。表 agreement（type 唯一非空）。
// 五个单篇文档标识 + 两个多行家族（faq.<类别>.<两位序号>、campaign_rule.<活动键>）。
// renderText：正文占位符 {{cfg.<键>}} / {{campaign.<字段>}} 按业务同一访问函数取值渲染（G-65）。
const { formatMinor } = require('./currency');
const cashoutLib = require('./cashout');
const { FALLBACK_RATE_BY_FULFILL } = require('./recycle');

const DOC_TYPES = ['terms', 'privacy', 'adult_self_exclusion', 'fairness', 'purchase_shipping'];
const FAMILIES = ['faq', 'campaign_rules'];
const DOC_SET = new Set(DOC_TYPES);

/** 单篇文档列表：只含五个单篇标识里 status=1 的行，按 sort,id 排序；不带 content */
function listDocs(db) {
  // L45：只列 legal_status='approved' 的行（draft/pending_legal 不下发 H5）
  const rows = db.prepare(`SELECT type, title, sort, updated_at, version, language, legal_status FROM agreement WHERE status = 1 AND (legal_status = 'approved' OR legal_status IS NULL) ORDER BY sort, id`).all();
  return rows.filter((r) => DOC_SET.has(r.type));
}

/** 取单篇文档（含 content）；不存在或 status≠1 → null */
function getDoc(db, type) {
  if (!DOC_SET.has(type)) return null;
  const row = db.prepare(`SELECT type, title, content, sort, status, updated_at, version, language, legal_status, effective_at FROM agreement WHERE type = ?`).get(type);
  if (!row || row.status !== 1) return null;
  // L45：法务状态守卫——draft/pending_legal 不下发 content（legal_reason 供诊断）
  const legalStatus = row.legal_status || 'approved'; // 旧行（列后加）视为已批准
  if (legalStatus !== 'approved') return { type: row.type, title: row.title, content: null, sort: row.sort, updated_at: row.updated_at, version: row.version, language: row.language, legal_status: legalStatus, unavailable: true };
  return { type: row.type, title: row.title, content: row.content, sort: row.sort, updated_at: row.updated_at, version: row.version || 1, language: row.language || 'es-MX', legal_status: legalStatus, effective_at: row.effective_at };
}

/** 用户接受记录（幂等：UNIQUE(member,type,version)） */
function acceptDoc(db, memberId, type) {
  const row = getDoc(db, type);
  if (!row || row.unavailable || !row.version) return { ok: false, reason: row && row.legal_status !== 'approved' ? 'pending_legal' : 'not-found' };
  db.prepare('INSERT OR IGNORE INTO agreement_acceptance (member_id, agreement_type, version) VALUES (?, ?, ?)').run(memberId, type, row.version);
  const got = db.prepare('SELECT accepted_at FROM agreement_acceptance WHERE member_id = ? AND agreement_type = ? AND version = ?').get(memberId, type, row.version);
  return { ok: true, version: row.version, accepted_at: got && got.accepted_at };
}

/** 查询用户对某协议的接受记录 */
function getAcceptance(db, memberId, type) {
  return db.prepare('SELECT agreement_type, version, accepted_at FROM agreement_acceptance WHERE member_id = ? AND agreement_type = ? ORDER BY version DESC LIMIT 1').get(memberId, type) || null;
}

// ───────── N31：占位符渲染 ─────────
/** 百分比：bps/100，最多两位小数去尾零（8000→80%，9250→92.5%） */
function pctFromBps(bps) {
  const v = Number(bps) / 100;
  return String(Number(v.toFixed(2))) + '%';
}

/** cfg 键表：与业务逻辑同一个访问函数取值（卡内写死） */
function cfgValues(db) {
  const cash = cashoutLib.getSettings(db);
  let ship = { free_threshold_cents: 50000, freight_cents: 12000, eta_days_min: 2, eta_days_max: 5 };
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'shipping_mx'").get();
    if (row) ship = { ...ship, ...JSON.parse(row.value) };
  } catch { /* 缺省 */ }
  // 回购率区间：在售槽位（blind_box_goods.status=1 且有 mx_meta）的 cashout_rate_bps 最小/最大
  let minBps = null, maxBps = null;
  const rows = db.prepare(`SELECT mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL`).all();
  for (const r of rows) {
    let mx; try { mx = JSON.parse(r.mx_meta); } catch { continue; }
    const bps = Number(mx && mx.cashout_rate_bps);
    if (!Number.isFinite(bps) || bps <= 0) continue;
    if (minBps === null || bps < minBps) minBps = bps;
    if (maxBps === null || bps > maxBps) maxBps = bps;
  }
  if (minBps === null || maxBps === null) {
    const rates = Object.values(FALLBACK_RATE_BY_FULFILL);
    minBps = Math.min(...rates); maxBps = Math.max(...rates);
  }
  return {
    cashout_fee: () => formatMinor('MXN', cash.fee_cents),
    cashout_min: () => formatMinor('MXN', cash.min_cents),
    kyc_threshold: () => formatMinor('MXN', cash.kyc_threshold_cents),
    shipping_free_threshold: () => formatMinor('MXN', ship.free_threshold_cents),
    shipping_fee: () => formatMinor('MXN', ship.freight_cents),
    shipping_eta_days: () => `${ship.eta_days_min} a ${ship.eta_days_max} días`,
    recycle_rate_min: () => pctFromBps(minBps),
    recycle_rate_max: () => pctFromBps(maxBps),
  };
}

/** campaign 占位符：本活动 campaign_config.config 里的同名字段；_cents→金额、_bps→百分比、其余整数原样 */
function campaignValues(db, campaignKey) {
  const row = db.prepare(`SELECT config FROM campaign_config WHERE key = ?`).get(campaignKey);
  if (!row) return {};
  let cfg; try { cfg = JSON.parse(row.config || '{}'); } catch { return {}; }
  const out = {};
  for (const [k, v] of Object.entries(cfg || {})) {
    if (typeof v === 'number' && Number.isInteger(v)) {
      if (k.endsWith('_cents')) out[k] = () => formatMinor('MXN', v);
      else if (k.endsWith('_bps')) out[k] = () => pctFromBps(v);
      else out[k] = () => String(v);
    }
  }
  return out;
}

/** 渲染：{{cfg.<键>}} / {{campaign.<字段>}} → 当前值；解析不了的替换为空串并 console.error；结果不得残留 {{ */
function renderText(db, text, { campaignKey } = {}) {
  if (typeof text !== 'string' || !text) return '';
  const cfgs = cfgValues(db);
  const camp = campaignKey ? campaignValues(db, campaignKey) : {};
  return text.replace(/\{\{(cfg|campaign)\.([a-z0-9_]+)\}\}/g, (raw, ns, key) => {
    let fn = null;
    if (ns === 'cfg') fn = cfgs[key];
    else fn = camp[key];
    if (typeof fn !== 'function') {
      console.error(`[legal-docs] 占位符无法解析: {{${ns}.${key}}}` + (campaignKey ? ` (campaign=${campaignKey})` : ''));
      return '';
    }
    return fn();
  });
}

// ───────── N31：两个家族 ─────────
/** group=faq：status=1 的 faq.* 行，按 sort,id；{ type, question, answer, category }，答案已渲染。
 *  category 取 keyword 列（种子写入的类别键；与 type 里的主题键是两个字段） */
function listFaq(db) {
  const rows = db.prepare(`SELECT type, title, content, keyword, sort, updated_at FROM agreement WHERE status = 1 AND type LIKE 'faq.%' ORDER BY sort, id`).all();
  return rows.map((r) => {
    const category = r.keyword || (r.type.match(/^faq\.([a-z_]+)\./) || [])[1] || 'otros';
    return { type: r.type, question: renderText(db, r.title), answer: renderText(db, r.content), category };
  });
}

/** group=campaign_rules：在售活动（enabled=1 且 category≠popup）各一项；missing=在售但无规则行的活动键 */
function listCampaignRules(db) {
  const campaigns = db.prepare(`SELECT id, key, name, config FROM campaign_config WHERE enabled = 1 AND category != 'popup' ORDER BY id`).all();
  const rules = db.prepare(`SELECT type, title, content, updated_at FROM agreement WHERE status = 1 AND type LIKE 'campaign_rule.%'`).all();
  const byKey = new Map(rules.map((r) => [r.type.slice('campaign_rule.'.length), r]));
  const items = [];
  const missing = [];
  for (const c of campaigns) {
    const rule = byKey.get(c.key);
    if (!rule) { missing.push(c.key); continue; }
    items.push({ key: c.key, name: c.name, title: renderText(db, rule.title, { campaignKey: c.key }), content: renderText(db, rule.content, { campaignKey: c.key }), updated_at: rule.updated_at });
  }
  return { items, missing };
}

module.exports = { DOC_TYPES, FAMILIES, listDocs, getDoc, acceptDoc, getAcceptance, renderText, listFaq, listCampaignRules, cfgValues, pctFromBps };

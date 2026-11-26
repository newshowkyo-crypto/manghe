// LOOP-K N29/G-62：合规文档读取层。表 agreement（type 唯一非空）。
// 五个单篇文档标识（N30–N31 共用；faq./campaign_rule. 两个家族由 N31 灌入与读取）。
const DOC_TYPES = ['terms', 'privacy', 'adult_self_exclusion', 'fairness', 'purchase_shipping'];
const FAMILIES = ['faq', 'campaign_rules'];
const DOC_SET = new Set(DOC_TYPES);

/** 单篇文档列表：只含五个单篇标识里 status=1 的行，按 sort,id 排序；不带 content */
function listDocs(db) {
  const rows = db.prepare(`SELECT type, title, sort, updated_at FROM agreement WHERE status = 1 ORDER BY sort, id`).all();
  return rows.filter((r) => DOC_SET.has(r.type));
}

/** 取单篇文档（含 content）；不存在或 status≠1 → null */
function getDoc(db, type) {
  if (!DOC_SET.has(type)) return null;
  const row = db.prepare(`SELECT type, title, content, sort, status, updated_at FROM agreement WHERE type = ?`).get(type);
  if (!row || row.status !== 1) return null;
  return { type: row.type, title: row.title, content: row.content, sort: row.sort, updated_at: row.updated_at };
}

module.exports = { DOC_TYPES, FAMILIES, listDocs, getDoc };

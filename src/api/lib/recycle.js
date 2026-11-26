// 回购服务（任务卡 J16 / M3 / 红线 A1 + API规格 §2）
// 回购价 = value_basis × 品类回收率（全部奖品 8000–9200 bps；LOOP-K N06/G-28：现金直出 100% 特例已删除）
// 防并发红线：UPDATE ... WHERE status=0 条件更新，changes=0 → 409 整单回滚
//   （参考 reference/blindbox-pay/app/service/BlindboxService.php recovery() 的 status=0 条件删除模式）
const wallet = require('./wallet');

const FALLBACK_RATE_BY_FULFILL = { digital: 9200, dropship: 8500, stock: 8000 };

/** 读某持有品的回购参数（mx_meta 快照） */
function loadRecycleParams(db, prizeId, memberId) {
  const prize = db
    .prepare('SELECT id, goods_id, goods_name, value_basis, status FROM prize_record WHERE id = ? AND member_id = ?')
    .get(prizeId, memberId);
  if (!prize) return { error: 'PRIZE_NOT_FOUND' };
  if (prize.status === 2) return { error: 'SHIPPING_IN_PROGRESS' };
  const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(prize.goods_id);
  let mx = null;
  try { mx = bg && bg.mx_meta ? JSON.parse(bg.mx_meta) : null; } catch { mx = null; }
  if (!mx) return { error: 'MX_META_MISSING' };
  // LOOP-K N06（G-28）：现金直出品与其它奖品一样读 mx_meta.cashout_rate_bps，缺省按履约类型；
  // 越界（<8000 或 >9200）不按越界值回购——按履约类型缺省纠正
  let rateBps = Number(mx.cashout_rate_bps) || FALLBACK_RATE_BY_FULFILL[mx.fulfill_type] || 8500;
  if (rateBps < 8000 || rateBps > 9200) rateBps = FALLBACK_RATE_BY_FULFILL[mx.fulfill_type] || 8500;
  return {
    prize_id: prize.id,
    goods_id: prize.goods_id,
    title: prize.goods_name,
    value_basis: Number(prize.value_basis) || 0,
    rate_bps: rateBps,
    fulfill_type: mx.fulfill_type || 'dropship',
    deliverable_countries: mx.deliverable_countries || ['MX'],
    special: mx.special || null,
  };
}

/** 实时报价（向下取整，商户利） */
function quote(params) {
  return Math.floor((params.value_basis * params.rate_bps) / 10000);
}

/**
 * 回购主流程（一单事务）：逐条条件锁定 → 汇总 → wallet.credit(prize_cash,'recycle')
 * @param items [{user_goods_id, num}]（num 仅支持 1：盲盒奖品为单件实体）
 */
function recycle(db, memberId, items) {
  if (!Array.isArray(items) || items.length === 0) {
    const e = new Error('items es obligatorio.');
    e.businessCode = 400;
    throw e;
  }
  const lines = [];
  const tx = db.transaction(() => {
    for (const it of items) {
      const params = loadRecycleParams(db, it.user_goods_id, memberId);
      if (params.error) {
        const e = new Error(`ERR_RECYCLE_${params.error}: faltan parámetros del artículo ${it.user_goods_id}`);
        e.businessCode = params.error === 'PRIZE_NOT_FOUND' ? 404 : (params.error === 'SHIPPING_IN_PROGRESS' ? 409 : 422);
        throw e;
      }
      // 防并发红线：条件更新（status 0→1），抢不到即整单回滚
      const locked = db
        .prepare('UPDATE prize_record SET status = 1, updated_at = datetime(\'now\') WHERE id = ? AND member_id = ? AND status = 0')
        .run(params.prize_id, memberId);
      if (!locked.changes) {
        const e = new Error(`ERR_CONCURRENT_RECYCLE: el artículo ${params.prize_id} ya fue procesado`);
        e.code = 'ERR_CONCURRENT_RECYCLE';
        e.businessCode = 409;
        throw e;
      }
      const cashout = quote(params);
      lines.push({
        goods_id: params.goods_id,
        prize_id: params.prize_id,
        title: params.title,
        value_basis: params.value_basis,
        rate: params.rate_bps / 10000,
        cashout,
        fulfill_type: params.fulfill_type,
      });
    }
    const total = lines.reduce((s, l) => s + l.cashout, 0);
    if (total > 0) {
      // LOOP-K N05（G-77）：回购逐笔明细进流水 meta（后台回购页显示金额的数据来源，N46）
      wallet.credit(db, memberId, total, 'prize_cash', 'recycle', 'recycle:' + lines.map((l) => l.prize_id).join(','), {
        meta: { lines: lines.map((l) => ({ prize_id: l.prize_id, goods_id: l.goods_id, value_cents: l.value_basis, rate_bps: Math.round(l.rate * 10000), amount_cents: l.cashout })) },
      });
    }
    return { prize_cash_added: total, lines };
  });
  return tx();
}

module.exports = { loadRecycleParams, quote, recycle, FALLBACK_RATE_BY_FULFILL };

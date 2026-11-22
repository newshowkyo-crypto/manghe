// 真实出金 Provider 骨架（L05 预接线；D-J2 冻结决策）——**预接线≠已联调**
// ready() 恒 false：PAYOUT_MODE=real 在实现落地前一律 ERR_PAYOUT_NOT_READY(503)，
// transition('paid') 事务内抛错 → 整体回滚（status 留 approved），绝不落无回执的 paid。
// 联调期按国家实现：MX=STP/DSPEI（CLABE）、CO=Nequi/Bancolombia、CL=Transferencia、PE=Yape
// 异步回执形态（D-J2）：create → provider_txn 落 spei_ref → webhook/state poll → paid 终态；
//   本骨架仅占位形状，pending→paid 的异步推进留联调期（ 现 transition 是同步单事务，实现时需拆两步）
function ready() {
  return false;
}

function payout(db, cashoutRow) {
  void db; void cashoutRow;
  const e = new Error('ERR_PAYOUT_NOT_READY: PAYOUT_MODE=real 但真实出金 Provider 未实现/未配置（凭证与沙箱联调后落地）');
  e.code = 'ERR_PAYOUT_NOT_READY';
  e.businessCode = 503;
  throw e;
}

module.exports = { name: 'real', ready, payout };

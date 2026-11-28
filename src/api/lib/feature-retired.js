/**
 * 退役功能统一响应（LOOP-K N01；G-02(b)）
 *
 * 被关停的旧体系接口对会员/后台一律返回业务码 410，文案只有一处。
 * 各关停卡（N01/N02/N04…）在路由处引用 featureRetired，原处理代码删除。
 *
 * L61（G-94）收口决策：任何保留的旧形状接口都写入 RETAINED_ALLOWLIST 和理由——
 * 清单是唯一事实源（legacy-surface.test 断言实挂别名全部登记）；新别名必须先登记再挂。
 */
const MSG = 'ERR_FEATURE_RETIRED: Esta función ya no está disponible';

function featureRetired(req, res) {
  res.json({ code: 410, msg: MSG, data: null });
}

// 保留的旧形状端点（与 routes/member-ext.js 实挂一致）——每条 path + reason
// 全部转发到统一实现（routes/address.js 同一处理器），仅路径形状是旧契约（H5 旧版本/分享落地页兼容）
const RETAINED_ALLOWLIST = [
  { path: '/my_address', reason: '地址列表旧形状别名 → 转发 /address/list 同一处理器（H5 旧版本与分享落地页兼容）' },
  { path: '/add_address', reason: '建址旧形状别名 → 转发 addressCreate 同一处理器（七项校验/默认唯一逻辑只有一份）' },
  { path: '/edit_address', reason: '编辑旧形状别名（body.id → params.id 适配）→ 转发 addressUpdate 同一处理器' },
  { path: '/delete_address', reason: '删除旧形状别名（body.id → params.id 适配）→ 转发 addressDelete 同一处理器' },
  { path: '/get_my_card', reason: '会员卡查询旧形状读端点（上游卡体系关闭后的只读余量视图，无写入口）' },
  { path: '/get_wxamp_share_qrcode', reason: '分享二维码旧形状读端点（分享链 L64 契约保留）' },
];

module.exports = { MSG, featureRetired, RETAINED_ALLOWLIST };

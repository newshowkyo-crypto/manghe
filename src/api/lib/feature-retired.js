/**
 * 退役功能统一响应（LOOP-K N01；G-02(b)）
 *
 * 被关停的旧体系接口对会员/后台一律返回业务码 410，文案只有一处。
 * 各关停卡（N01/N02/N04…）在路由处引用 featureRetired，原处理代码删除。
 */
const MSG = 'ERR_FEATURE_RETIRED: Esta función ya no está disponible';

function featureRetired(req, res) {
  res.json({ code: 410, msg: MSG, data: null });
}

module.exports = { MSG, featureRetired };

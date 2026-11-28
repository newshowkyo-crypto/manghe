/**
 * 退役功能统一响应（LOOP-K N01；G-02(b)）
 *
 * 被关停的旧体系接口对会员/后台一律返回业务码 410，文案只有一处。
 * 各关停卡（N01/N02/N04…）在路由处引用 featureRetired，原处理代码删除。
 *
 * L61 (G-94): any retained legacy-shape endpoint must be registered in RETAINED_ALLOWLIST with a reason.
 * The list is the single source of truth (legacy-surface.test asserts parity with mounted aliases);
 * a new alias must be registered here before it is mounted.
 */
const MSG = 'ERR_FEATURE_RETIRED: Esta función ya no está disponible';

function featureRetired(req, res) {
  res.json({ code: 410, msg: MSG, data: null });
}

// L61 (G-94): retained legacy-shape endpoints (single source of truth; legacy-surface.test asserts parity
// with routes/member-ext.js). Each entry forwards to the unified implementation; only the path shape is legacy.
const RETAINED_ALLOWLIST = [
  { path: '/my_address', reason: 'Alias legado de lista de direcciones -> reenvia al mismo handler de /address/list (compat H5 antiguo y landing de compartir)' },
  { path: '/add_address', reason: 'Alias legado de crear direccion -> reenvia a addressCreate (una sola implementacion: validacion de 7 campos y default unico)' },
  { path: '/edit_address', reason: 'Alias legado de editar (adapta body.id a params.id) -> reenvia a addressUpdate' },
  { path: '/delete_address', reason: 'Alias legado de eliminar (adapta body.id a params.id) -> reenvia a addressDelete' },
  { path: '/get_my_card', reason: 'Lectura legado de tarjetas de membresia (vista de solo lectura tras cierre del sistema upstream, sin escritura)' },
  { path: '/get_wxamp_share_qrcode', reason: 'Lectura legado de QR de compartir (contrato de cadena de invitaciones L64)' },
];

module.exports = { MSG, featureRetired, RETAINED_ALLOWLIST };

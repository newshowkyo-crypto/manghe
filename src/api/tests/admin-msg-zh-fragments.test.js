/**
 * admin-msg-zh-fragments.test.js — 上架 / 槽位守卫的拒绝原因必须整体是中文。
 *
 * 守卫回的是 `ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — <原因>`，冒号后的原因是西语；
 * 此前映射只换掉错误码，原因原样透传（运营看不懂该改什么）。本文件钉住 FRAGMENTS 片段映射：
 * 原因句式逐条译出、已知原因里不再残留西语，且原有映射（EXACT / ERR_MAP / PATTERNS）不受影响。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const FILE = path.resolve(__dirname, '../../admin/src/utils/admin-msg-zh.js');
const SPANISH = /[áéíóúñÁÉÍÓÚÑ¿¡]|Guardado|Criterios|debe|premios|slots en venta|supera el tope/;

const load = async () => import(pathToFileURL(FILE).href);

test('守卫拒绝原因：冒号后的西语片段译成中文', async () => {
  const { adminMsgZh } = await load();
  const cases = [
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ERR_ODDS_SUM: Σodds_bps=9500 debe ser exactamente 10000', '期望价值低于售价（红线 A2）：概率总和 9500 ≠ 10000'],
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ERR_EV_BELOW_PRICE: EV=900 < price=1000', '期望价值低于售价（红线 A2）：期望价值 900 低于售价 1000'],
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — Criterios de publicación no cumplidos: sin slots en venta', '期望价值低于售价（红线 A2）：上架条件不满足：没有在售槽位'],
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — Criterios de publicación no cumplidos: falta mx.price_cents', '期望价值低于售价（红线 A2）：上架条件不满足：缺少 MX 售价'],
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ERR_RTP_INPUT: price debe ser un número positivo', '期望价值低于售价（红线 A2）：售价必须是正数'],
    ['ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ERR_EMPTY_ITEMS: la loot table no puede estar vacía', '期望价值低于售价（红线 A2）：没有槽位'],
    ['ERR_RECYCLE_EV_OVER_CAP: el valor esperado tras reciclaje 990 supera el tope 950 (precio×95%)', '回购后期望超过售价 95% 上限（G-28）：回购后期望 990 超过上限 950（售价 × 95%）'],
    ['ERR_MSRP_SOURCE_REQUIRED: estos premios no tienen fuente de valor: 12, 13', '奖品缺少估值来源（红线 14/G-14）：奖品 ID：12, 13'],
    ['ERR_MSRP_MISMATCH: el valor del slot no coincide con el valor de referencia del premio (slots: 12, 13)', '槽位面值与奖品参考估值不一致：槽位 ID：12, 13'],
  ];
  for (const [input, expected] of cases) {
    assert.strictEqual(adminMsgZh(input), expected, input);
    assert.ok(!SPANISH.test(adminMsgZh(input)), '仍残留西语：' + adminMsgZh(input));
  }
});

test('守卫拒绝原因：多条原因用分号连接时逐条译出', async () => {
  const { adminMsgZh } = await load();
  const out = adminMsgZh('ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ERR_ODDS_SUM: Σodds_bps=8000 debe ser exactamente 10000; ERR_EV_BELOW_PRICE: EV=500 < price=1000');
  assert.strictEqual(out, '期望价值低于售价（红线 A2）：概率总和 8000 ≠ 10000；期望价值 500 低于售价 1000');
});

test('原有映射不受影响：整句、错误码、句式、未命中', async () => {
  const { adminMsgZh, isMapped } = await load();
  assert.strictEqual(adminMsgZh('Creado correctamente.'), '创建成功。');
  // 冒号后是没译出的西语时不透传，只留错误码的中文释义
  assert.strictEqual(adminMsgZh('ERR_RATE_OUT_OF_RANGE: la tasa de reciclaje del slot debe ser 8000..9200 bps (N06/G-28)'), '回购率超出区间（须 8000–9200 bps，G-28）');
  assert.strictEqual(adminMsgZh('ERR_FEATURE_RETIRED: Esta función ya no está disponible'), '该功能已下线');
  // 冒号后是字段名 / 数值时保留
  assert.strictEqual(adminMsgZh('ERR_REQUIRED_FIELD: position'), '缺少必填项：position');
  assert.strictEqual(adminMsgZh('ERR_BAD_PARCEL: weight_kg debe ser un número positivo'), '包裹尺寸 / 重量无效（须为正数）：weight_kg 须为正数');
  assert.strictEqual(adminMsgZh('ERR_ADMIN_LOCKED: Cuenta bloqueada temporalmente por intentos fallidos. Intenta de nuevo en 30 segundos.'), '账号已因连续失败被临时锁定：请在 30 秒后重试');
  assert.strictEqual(adminMsgZh('Eliminado correctamente: 3 registros'), '删除成功：3 条记录');
  assert.strictEqual(adminMsgZh('ERR_IN_USE'), '存在关联数据，不能删除');
  // 清单外的 ERR_BAD_<字段>（admin-mx 按字段拼的错误码）
  assert.strictEqual(adminMsgZh('ERR_BAD_ODDS_BPS: debe ser un entero no negativo'), 'odds_bps：须为非负整数');
  // 修改密码的三个错误码（句式表）
  assert.strictEqual(adminMsgZh('ERR_OLD_PASSWORD: la contraseña actual no es correcta'), '当前密码不正确');
  // 未命中：原样返回，isMapped 为 false（不静默伪造）
  const unknown = 'Mensaje desconocido del servidor';
  assert.strictEqual(adminMsgZh(unknown), unknown);
  assert.strictEqual(isMapped(unknown, adminMsgZh(unknown)), false);
  assert.strictEqual(adminMsgZh(''), '');
});

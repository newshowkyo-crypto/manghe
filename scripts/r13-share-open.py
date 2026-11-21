from pathlib import Path
import shutil
r=Path(__file__).resolve().parents[1]
backup=r/'docs/evidence/r13-20261109-131855/source-before-shared-open'
for name in ['src/api/routes/order.js','src/api/routes/blind_box.js']:
 p=r/name; dest=backup/name; dest.parent.mkdir(parents=True,exist_ok=True)
 if not dest.exists(): shutil.copy2(p,dest)
p=r/'src/api/routes/order.js';s=p.read_text(encoding='utf-8')
start=s.index("router.post('/create', (req, res) => {"); end=s.index('// ==================== 开盒（抽奖）')
part=s[start:end].replace("router.post('/create', (req, res) => {", "function createOrder(req, res, options = {}) {\n  const action = options.action || 'create_order';")
part=part.replace("'create_order'",'action').replace("const action = options.action || action;","const action = options.action || 'create_order';")
assert part.rstrip().endswith('});')
part=part.rstrip()[:-3]+"}\nrouter.post('/create', (req, res) => createOrder(req, res));\n\n"
s=s[:start]+part+s[end:]
start=s.index("router.post('/draw', (req, res) => {");end=s.index('// ==================== 我的订单')
part=s[start:end].replace("router.post('/draw', (req, res) => {",'function drawOrder(req, res) {')
assert part.rstrip().endswith('});')
part=part.rstrip()[:-3]+"}\nrouter.post('/draw', drawOrder);\n\n"
s=s[:start]+part+s[end:]
s=s.replace('module.exports = router;','module.exports = router;\nmodule.exports.handlers = { createOrder, drawOrder };')
p.write_text(s,encoding='utf-8')
p=r/'src/api/routes/blind_box.js';s=p.read_text(encoding='utf-8')
start=s.index('// ==================== 开盒（');end=s.index('// ==================== 额外端点')
new='''// One committed operation: purchase + draw + replay record share the outer transaction.
// The ordinary order routes call these exact handlers; nested SQLite transactions use savepoints.
router.post('/open', authMiddleware, (req, res) => {
  const { positiveInteger, id, requestId } = require('../lib/validate');
  const { bodyHash, findExisting, saveResult } = require('../lib/idempotency');
  const { createOrder, drawOrder } = require('./order').handlers;
  const { box_id, count = 1, request_id } = req.body;
  const box = id(box_id), quantity = positiveInteger(count), key = requestId(request_id);
  if (!box.valid || !quantity.valid || !key.valid) {
    return res.json({ code: 400, msg: 'box_id、count 或 request_id 不合法', data: null });
  }
  const db = getDB(), action = 'blind_box_open';
  const hash = bodyHash(action, { box_id: box.value, count: quantity.value });
  function invoke(handler, body, options) {
    let response;
    handler({ user: req.user, body }, { json(value) { response = value; return value; } }, options);
    if (!response || response.code !== 200) {
      const error = new Error('OPEN_STEP_FAILED');
      error.response = response || { code: 500, msg: '开盒失败', data: null };
      throw error;
    }
    return response.data;
  }
  try {
    const result = db.transaction(() => {
      const existing = findExisting(db, req.user.id, action, key.value);
      if (existing) {
        if (existing.body_hash !== hash) {
          const error = new Error('REQUEST_CONFLICT');
          error.response = { code: 409, msg: 'request_id 已存在但请求内容不同', data: null };
          throw error;
        }
        return JSON.parse(existing.result_json);
      }
      const order = invoke(createOrder, { box_id: box.value, buy_count: quantity.value, request_id: key.value }, { action: 'open_create' });
      const draw = invoke(drawOrder, { order_no: order.order_no });
      const result = { ...order, ...draw };
      saveResult(db, req.user.id, action, key.value, hash, result);
      return result;
    }).immediate();
    return res.json({ code: 200, msg: '开盒成功', data: result });
  } catch (error) {
    if (error.response) return res.json(error.response);
    console.error('[blind_box/open]', error.message);
    return res.json({ code: 500, msg: '开盒失败', data: null });
  }
});

'''
s=s[:start]+new+s[end:];p.write_text(s,encoding='utf-8')

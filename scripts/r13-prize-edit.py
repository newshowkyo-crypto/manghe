from pathlib import Path
import shutil,json,hashlib
r=Path(__file__).resolve().parents[1];out=r/'docs/evidence/r13-20261109-103231'
def backup(n):
 p=out/'source-before'/n
 if not p.exists():p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(r/n,p)
for name, routes in [
 ('src/api/routes/prize_record.js',[('move_to_safe_box','safe',', {in_safe_box:1}'),('move_out_safe_box','safe',', {in_safe_box:0}'),('apply_deliver','deliver',''),('confirm_receipt','receipt',''),('prize_give','transfer','')]),
 ('src/api/routes/order-ext.js',[('apply_deliver','deliver',''),('confirm_deliver','receipt',''),('prize_give','transfer',''),('prize_safe_box','safe','')])]:
 backup(name);p=r/name;s=p.read_text(encoding='utf-8')
 s=s.replace("const router = express.Router();","const router = express.Router();\nconst prizeActions = require('../lib/prize-actions');",1)
 for route, action,extra in routes:
  start=s.index("router.post('/"+route+"',")
  end=s.index('\n});',start)+len('\n});')
  s=s[:start]+"router.post('/"+route+"', prizeActions.handler(getDB, prizeActions."+action+extra+"));"+s[end:]
 p.write_text(s,encoding='utf-8')
name='src/api/lib/probability.js';backup(name);p=r/name;s=p.read_text(encoding='utf-8')
s=s.replace('WHERE id IN (${placeholders})','WHERE id IN (${placeholders}) AND box_id = ? AND odds_id = ?')
s=s.replace('`).all(...goodsIds);','`).all(...goodsIds, boxId, oddsId);')
s=s.replace('goods.filter(g => g.status === 1 && g.rate > 0)','goods.filter(g => g.status === 1 && g.rate > 0 && (g.stock === -1 || g.stock > 0))')
s=s.replace('if (!levelGoods.length)', 'if (!levelGoods || !levelGoods.length)')
p.write_text(s,encoding='utf-8')
name='src/api/routes/order.js';backup(name);p=r/name;s=p.read_text(encoding='utf-8')
needle='      const { prize, odds: levelOdds, weight } = result;'
s=s.replace(needle,needle+'''
      // Reserve each selected item before the next draw reads remaining stock.
      // This write rolls back with the entire draw on any later failure.
      if (prize.stock !== -1) {
        const reserved = db.prepare('UPDATE blind_box_goods SET stock=stock-1 WHERE id=? AND stock>0').run(prize.id);
        if (!reserved.changes) throw new Error('STOCK_EMPTY');
      }
''',1)
a=s.index('    // 批次 C：扣减库存（原子约束）');b=s.index('    db.prepare(`\n      UPDATE blind_box SET sales_count',a)
s=s[:a]+s[b:]
p.write_text(s,encoding='utf-8')
print('Shared transactional prize actions and per-draw stock reservation applied')

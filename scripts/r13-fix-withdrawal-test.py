from pathlib import Path
p=Path(__file__).resolve().parents[1]/'src/api/scripts/r12-verify-b05-withdrawal-tx.cjs'
s=p.read_text(encoding='utf-8')
a=s.index('const API_BASE =');b=s.index('\nlet passed',a)
s=s[:a]+'''const { getApiUrl, getDbPath } = require('../lib/test-config');
const API_BASE = getApiUrl();
const DB_PATH = getDbPath();
const RUN_ID = process.env.RUN_ID;
if (!RUN_ID) throw new Error('RUN_ID is required');
const suffix = Date.now().toString(36);
const syntheticPassword = require('crypto').randomBytes(18).toString('hex');
'''+s[b:]
s=s.replace("bcrypt.hashSync('Test@123456', 10)","bcrypt.hashSync(syntheticPassword, 10)")
a=s.index('  // 清理上一轮测试数据');b=s.index('  // ===== 场景 A',a)
s=s[:a]+'''  // This run retains all evidence. Never clear earlier fixture accounts or replay records.
'''+s[b:]
s=s.replace("setupMember(db, 'jpy_fault')","setupMember(db, 'jpy_fault_'+suffix)")
s=s.replace("login(`r12jpy_fault`, 'Test@123456')","login(`r12jpy_fault_${suffix}`, syntheticPassword)")
a=s.index('  // 故障注入：创建同名 VIEW');b=s.index("  const requestId =",a)
s=s[:a]+'''  // Fault only this run's synthetic member/action; keep the complete idempotency history.
  db.exec(`CREATE TRIGGER r13_withdrawal_fault BEFORE INSERT ON idempotency_log
    WHEN NEW.member_id=${memberIdA} AND NEW.action='withdrawal'
    BEGIN SELECT RAISE(ABORT,'R13 withdrawal storage fault'); END`);
'''+s[b:]
a=s.index('  // 移除故障：');b=s.index('  // ===== 场景 B',a)
s=s[:a]+"  db.exec('DROP TRIGGER r13_withdrawal_fault');\n\n"+s[b:]
s=s.replace("setupMember(db, 'cny_control')","setupMember(db, 'cny_control_'+suffix)")
s=s.replace("login(`r12cny_control`, 'Test@123456')","login(`r12cny_control_${suffix}`, syntheticPassword)")
a=s.index("  const boxes = (await request('GET', '/api/box/list'))");b=s.index('  if (targetBox)',a)
s=s[:a]+'''  const { getActiveVersion } = require('../lib/probability');
  const candidates = db.prepare('SELECT * FROM blind_box WHERE status=1 AND price>0 ORDER BY id').all();
  const targetBox = candidates.find(box => {
    const version=getActiveVersion(db,box.id);
    if (!version) return false;
    const rateField=version.snapshot.rate_field || 'rate';
    const levels=(version.snapshot.odds || []).filter(o=>(o[rateField] || 0)>0);
    return levels.length && levels.every(o => db.prepare(`SELECT COUNT(*) n FROM blind_box_goods
      WHERE box_id=? AND odds_id=? AND status=1 AND rate>0 AND (stock=-1 OR stock>0)`).get(box.id,o.id).n>0);
  });
'''+s[b:]
a=s.index('  // ===== 清理 =====');b=s.index('  db.close();',a)
s=s[:a]+"  // Keep this run's synthetic orders and ledger entries for review.\n"+s[b:]
s=s.replace("  console.log('  测试数据已清理');","  console.log('  本轮合成记录已保留供复查');")
p.write_text(s,encoding='utf-8')
print('Withdrawal test guarded; fixture selection and scoped fault fixed; original assertions retained')

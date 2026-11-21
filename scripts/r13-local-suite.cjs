// Owned harness handles port/DB/fixture identity before any write.
if(process.argv[2]!=='r12-verify-b05-withdrawal-tx.cjs')throw Error('Script not reviewed for this runner');
require('../src/api/lib/test-config').getWriteContext({api:false});
process.env.R13_WITHDRAWAL='1';
require('../src/api/scripts/r13-verify-shop.cjs');

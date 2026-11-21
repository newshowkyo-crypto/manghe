// Owned batch-2 runner: verifies DB identity before requiring the write script.
const allowed = ['r14-verify-b01-yfs.cjs', 'r14-verify-b04-operations.cjs'];
const script = process.argv[2];
if (!allowed.includes(script)) throw Error('Script not reviewed for this runner');
require('../src/api/lib/test-config').getWriteContext({ api: false });
require('../src/api/scripts/' + script);

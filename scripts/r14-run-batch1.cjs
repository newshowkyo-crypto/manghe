// Owned batch-1 runner: verifies DB identity before requiring the write script.
if (process.argv[2] !== 'r14-verify-b02-b03-b05.cjs') throw Error('Script not reviewed for this runner');
require('../src/api/lib/test-config').getWriteContext({ api: false });
require('../src/api/scripts/r14-verify-b02-b03-b05.cjs');

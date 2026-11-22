// 3PL mock（兼容转发；L06 起 Provider 抽象在 services/3pl/，mock 实现迁入 services/3pl/mock.js）
// 既有 require 方（tests/shipping.test.js 等）不受影响；新代码请用 services/3pl
module.exports = require('./3pl/mock');

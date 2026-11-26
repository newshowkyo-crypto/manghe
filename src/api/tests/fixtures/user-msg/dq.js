// N27 词法夹具 dq：含转义引号的双引号中文必须报
const x = "dijo \"hola\" 中文"; // 应报
const y = "normal \"quoted\" text"; // 不报
const z = 'it\'s 中文 ok'; // 应报

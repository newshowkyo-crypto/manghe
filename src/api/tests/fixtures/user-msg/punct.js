// N27 词法夹具 punct：中文标点与全角字符必须报
const a = 'Hola，mundo'; // 应报（全角逗号）
const b = '（括号）中文'; // 应报
const c = 'normal'; // 不报

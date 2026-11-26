// N27 词法夹具 tpl：跨行模板与嵌套 ${} 内的中文必须报
const a = `linea uno
segunda línea con 中文`; // 应报（第3行）
const b = `outer ${`inner ${'中文'} more`} end`; // 应报（第4行）
const c = `plain ${x + 1} ok`; // 不报
const d = `${'es'} 中文 ${y}`; // 应报（第6行）

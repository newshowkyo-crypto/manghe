// N27 词法夹具 regex：正则字面量里的引号/斜杠不得带偏词法
const r1 = /['"]/;
const s1 = '中文'; // 应报：正则之后出现的中文串
const r2 = /\/\//;
const s2 = "中文2"; // 应报
const q = a.replace(/x/g, '');
const s3 = '中文3'; // 应报
const re = /中文正则/; // 不报（正则字面量里的中文）
const div = a / b;
const s4 = '中文4'; // 应报（除号之后）
const s5 = 'http://ejemplo.com/ruta'; // 不报（字符串里的 //）
const flag = s5 === s4 ? 1 : 0;
const s6 = '中文5'; // 应报

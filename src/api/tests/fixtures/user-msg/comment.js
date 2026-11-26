// N27 词法夹具 comment：注释里的中文不报；注释后的真串报出
// 行注释 中文
/* 块注释
   跨行 中文 */
const ok = 'texto'; // 不报
const hit = '中文'; // 应报
const u = 'http://x.com/a'; // 不报（字符串里的 // 不是注释）
// 注释里嵌 // 双斜杠 中文
const hit2 = "中文2"; // 应报

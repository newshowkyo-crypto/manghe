// N27 词法夹具 multi：一行多个字符串之一含中文；英文消息不报
const a = 'ok', b = '中文'; // 应报
const c = 'Error interno', d = 'otro'; // 不报

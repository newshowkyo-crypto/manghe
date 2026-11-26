// LOOP-K N30（G-83）：禁词表与检测函数。词表写死三组（卡内定死，N33 复用）。
// 西语词按去重音、不分大小写匹配（整词或短语级——按词边界）。
const GROUPS = {
  gambling: ['casino', 'apuesta', 'apuestas', 'apostar', 'juego de azar', 'lotería', 'gambling', 'gamble', 'betting', '赌', '博彩'],
  profit: ['ganar dinero garantizado', 'ganancia garantizada', 'ganancias garantizadas', 'retorno garantizado', 'inversión', 'rentabilidad', 'rentable', 'sin riesgo', 'riesgo cero', '100% garantizado', '稳赚', '保证回本'],
  currency: ['¥', '￥', '人民币', 'RMB', 'CNY', 'yuan', '元'],
};
const ALL_WORDS = [...GROUPS.gambling, ...GROUPS.profit, ...GROUPS.currency];

// 去重音：á→a, é→e, í→i, ó→o, ú→u, ü→u, ñ→n（ñ 不去——Spanish 词里 ñ 是独立音位；仅重音符去）
const DEACCENT = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' };
function deaccent(s) {
  return s.toLowerCase().replace(/[áéíóúü]/g, (c) => DEACCENT[c]);
}

/** 返回 [{ word, group, index }]；text 为任意字符串 */
function findBannedWording(text) {
  const hits = [];
  if (typeof text !== 'string' || !text) return hits;
  const norm = deaccent(text);
  for (const word of ALL_WORDS) {
    const w = deaccent(word);
    if (/[a-z0-9]/.test(w)) {
      // 字母词：词边界匹配（词首词尾允许带重音已归一）
      const re = new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)', 'g');
      let m;
      while ((m = re.exec(norm)) !== null) {
        hits.push({ word, group: groupOf(word), index: m.index + m[1].length });
        re.lastIndex = m.index + m[1].length + w.length; // 继续找下一处
      }
    } else {
      // 符号/汉字：直接子串
      let idx = norm.indexOf(w);
      while (idx !== -1) {
        hits.push({ word, group: groupOf(word), index: idx });
        idx = norm.indexOf(w, idx + w.length);
      }
    }
  }
  return hits;
}
function groupOf(word) {
  for (const [g, list] of Object.entries(GROUPS)) if (list.includes(word)) return g;
  return 'unknown';
}

module.exports = { GROUPS, ALL_WORDS, findBannedWording, deaccent };

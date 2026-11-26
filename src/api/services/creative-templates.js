// 素材自动生成（任务卡 K12 / M20 + M22 素材位）
// 三基础模板 T1 静态图 SVG / T2 短视频分镜 JSON / T3 轮播；T4-T6 BR 专属（淘汰/幸存/奖池）
// 数据源：真实流水（leaderboard），无数据标 DEMO 水印（红线 C12）
const crypto = require('crypto');

const SIZES = [
  { name: '468x60', w: 468, h: 60 },
  { name: '728x90', w: 728, h: 90 },
  { name: '300x250', w: 300, h: 250 },
  { name: '320x50', w: 320, h: 50 },
  { name: '1080x1920', w: 1080, h: 1920 },
];

function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function svgFor(template, size, copy) {
  const { w, h } = size;
  const fs = Math.max(12, Math.min(34, Math.floor(h / 5)));
  const bg = template.startsWith('br') ? '#312e81' : '#7c3aed';
  const accent = template === 'br_survivor' ? '#22c55e' : template === 'br_eliminated' ? '#ef4444' : '#fde047';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="${bg}"/>
  <text x="50%" y="38%" fill="${accent}" font-family="sans-serif" font-weight="800" font-size="${fs + 4}" text-anchor="middle">${esc(copy.head)}</text>
  <text x="50%" y="60%" fill="#fff" font-family="sans-serif" font-size="${fs}" text-anchor="middle">${esc(copy.sub)}</text>
  <text x="50%" y="82%" fill="#fff" opacity="0.85" font-family="sans-serif" font-size="${Math.max(10, fs - 8)}" text-anchor="middle">${esc(copy.cta)}</text>
  ${copy.demo ? `<text x="4%" y="96%" fill="#fff" opacity="0.5" font-size="10">DEMO</text>` : ''}
</svg>`;
}

function buildCopy(db, campaignKey) {
  // 真实流水优先：近 24h 最高奖（leaderboard 同源）；无数据 → DEMO
  let real = null;
  try {
    real = db.prepare(`SELECT pr.goods_name, pr.value_basis, m.mobile FROM fair_open_record f
      JOIN prize_record pr ON pr.goods_id = f.goods_id AND pr.member_id = f.member_id
      JOIN member m ON m.id = f.member_id
      WHERE f.created_at >= datetime('now','-24 hours') ORDER BY pr.value_basis DESC LIMIT 1`).get();
  } catch { real = null; }
  if (real) {
    const who = (real.mobile || '').slice(-2).padStart(6, '*');
    return {
      head: `${who} ganó MX$${(real.value_basis / 100).toLocaleString('es-MX')}`,
      sub: campaignKey === 'br' ? 'Batalla Real · sobrevive y gana' : 'Caja Misteriosa MX · premios reales',
      cta: 'JUEGA AHORA →',
      demo: false,
    };
  }
  return { head: 'Caja Misteriosa MX', sub: 'Premios reales · probabilidades transparentes', cta: 'JUEGA AHORA →', demo: true };
}

/** 生成：返回 entries [{name, data}]（zip 输入） */
function generate(db, campaignKey, template, sizes) {
  const copy = buildCopy(db, campaignKey);
  const out = [];
  const list = (sizes && sizes.length ? SIZES.filter((s) => sizes.includes(s.name)) : SIZES);
  if (template === 't1' || template === 'br_eliminated' || template === 'br_survivor' || template === 'br_pot') {
    for (const size of list) out.push({ name: `${template}_${size.name}.svg`, data: svgFor(template, size, copy) });
  } else if (template === 't2') {
    const story = { duration_s: 15, scenes: [
      { t: 0, text: copy.head }, { t: 5, text: copy.sub }, { t: 10, text: copy.cta },
    ], demo: copy.demo, campaign: campaignKey };
    out.push({ name: `t2_storyboard_${campaignKey}.json`, data: JSON.stringify(story) });
  } else if (template === 't3') {
    const carousel = { frames: [copy.head, copy.sub, copy.cta].map((text, i) => ({ frame: i + 1, text })), demo: copy.demo };
    out.push({ name: `t3_carousel_${campaignKey}.json`, data: JSON.stringify(carousel) });
  } else {
    const e = new Error('template debe ser t1|t2|t3|br_eliminated|br_survivor|br_pot.'); e.businessCode = 422; throw e;
  }
  return out;
}

module.exports = { generate, SIZES, buildCopy };

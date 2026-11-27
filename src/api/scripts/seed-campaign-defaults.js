// 15 项活动默认配置灌入（任务卡 J11 / API规格 §12 + v2 D 节）
// 幂等：INSERT OR IGNORE（后台改过的配置不被覆盖）
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
const { getDB } = require('../lib/db');

const DEFAULTS = [
  // ---- 冷启动 4（API规格 §12 表1）----
  { key: 'freebox', name: 'Caja gratis al registrarte', category: 'coldstart', enabled: 1, budget: 20000000,
    config: { box_id: 8009, reward_type: 'free_draw', value_cents: 500, frequency: 'daily_device' } },
  { key: 'first_deposit_bonus', name: '100% en tu primera recarga', category: 'coldstart', enabled: 1, budget: 50000000,
    config: { min_deposit_cents: 10000, bonus_rate_bps: 10000, max_bonus_cents: 10000, frequency: 'once_member' } },
  { key: 'first_open_cash', name: 'MX$20 seguro en tu primera apertura', category: 'coldstart', enabled: 1, budget: 20000000,
    config: { cash_cents: 2000, frequency: 'once_member' } },
  { key: 'deposit_double_24h', name: '+50% extra en 24h', category: 'coldstart', enabled: 1, budget: 30000000,
    config: { window_hours: 24, extra_rate_bps: 5000, max_extra_cents: 5000 } },
  // ---- 常驻 5（§12 表2）----
  { key: 'deposit_tiers', name: 'Escalones de recarga', category: 'evergreen', enabled: 1, budget: 80000000,
    config: { tiers: [ { min_cents: 10000, rate_bps: 1000 }, { min_cents: 30000, rate_bps: 1500 }, { min_cents: 50000, rate_bps: 2000 } ], frequency: 'daily_member' } },
  { key: 'combo_multiplier', name: 'Rachas de apertura', category: 'evergreen', enabled: 1, budget: 0,
    config: { counts: [3, 5, 10], boost_bps: 200 } },
  { key: 'recycle_reopen', name: 'Recicla y abre +5%', category: 'evergreen', enabled: 1, budget: 20000000,
    config: { bonus_rate_bps: 500, window_minutes: 10 } },
  { key: 'daily_free_box', name: 'Caja gratis diaria (30s)', category: 'evergreen', enabled: 1, budget: 30000000,
    config: { require_dwell_seconds: 30, value_cents: 500, frequency: 'daily_member' } },
  { key: 'kol_room', name: 'Caja exclusiva KOL', category: 'evergreen', enabled: 1, budget: 0,
    config: { boost_bps: 300 } },
  // ---- 扩展 5（v2 D 节；#7 PVP 属 LOOP-B）----
  { key: 'signin_ladder', name: 'Escalera de 7 días', category: 'extension', enabled: 1, budget: 50000000,
    config: { days: 7, day7_cash_cents: 5000 } },
  { key: 'double_hours', name: 'Horas dobles', category: 'extension', enabled: 1, budget: 40000000,
    config: { slots: [ { start: '12:00', end: '14:00' }, { start: '19:00', end: '21:00' }, { start: '23:00', end: '23:59' } ], double_rate_bps: 10000, max_cents: 20000 } },
  { key: 'box_rain', name: 'Lluvia de cajas', category: 'extension', enabled: 1, budget: 20000000,
    config: { per_round: 20, at_minutes: [0, 30], value_cents: 9900 } },
  { key: 'rolling_gold', name: 'Oro rodante x1.5', category: 'extension', enabled: 1, budget: 30000000,
    config: { window_minutes: 5, boost_bps: 5000, max_bonus_cents: 10000 } },
  { key: 'comeback_bomb', name: 'Caja de regreso MX$30', category: 'extension', enabled: 1, budget: 20000000,
    config: { inactive_days: 7, cash_cents: 3000, once_per_days: 30 } },
  { key: 'first_cashout_boost', name: 'Primer retiro sin comisión + MX$20', category: 'extension', enabled: 1, budget: 10000000,
    config: { bonus_cents: 2000 } },
  { key: 'pwa_install', name: 'Instala la app y recibe 1 caja GRATIS', category: 'coldstart', enabled: 1, budget: 20000000,
    config: { reward_cents: 500, frequency: 'once_device' } },
  // ---- 弹窗组（v2 B/C 节，J25/J26 消费）----
  { key: 'welcome_stack', name: 'Pila de bienvenida (popups pre-registro)', category: 'popup', enabled: 1, budget: 0,
    config: {
      popups: [
        { key: 'welcome_gift', delay_sec: 3, priority: 1, text: '¡Bienvenido! Tu primera caja gratis te espera', cta: 'Reclamar' },
        { key: 'countdown_bar', priority: 3, seconds: 899, text: 'Tu caja GRATIS expira en {mmss}' },
        { key: 'winners_toast', priority: 4, interval_sec: 8, enabled_when: 'has_real_drops' },
        { key: 'exit_retain', priority: 2, text: '¡Espera! Tu caja GRATIS sigue disponible' },
        { key: 'register_gate', priority: 0, text: 'Crea tu cuenta para abrir' },
      ],
    } },
];

function main() {
  const db = getDB();
  const ins = db.prepare(`INSERT OR IGNORE INTO campaign_config
    (key, name, category, enabled, config, budget_total, budget_used)
    VALUES (?, ?, ?, ?, ?, ?, 0)`);
  let inserted = 0;
  for (const d of DEFAULTS) {
    const r = ins.run(d.key, d.name, d.category, d.enabled, JSON.stringify(d.config), d.budget);
    inserted += r.changes;
  }
  const total = db.prepare('SELECT count(*) c FROM campaign_config').get().c;
  console.log(`[seed-campaign-defaults] 新插 ${inserted}，现有 ${total}（要求 ≥14）`);
  if (total < 14) { console.error('[seed-campaign-defaults] FAIL'); process.exit(1); }
  console.log('[seed-campaign-defaults] OK:', DEFAULTS.map((d) => d.key).join(', '));
}

if (require.main === module) main();
module.exports = { main };

/**
 * 公开配置键白名单（LOOP-K N49 / G-82）
 * GET /api/config/system、GET /api/common/get_general、GET /api/common/get_config 只返回本清单内的键。
 * 「以 H5 实际读取的键为准」——每键在 src/h5/src 至少被读一次（admin-public-config.test 有断言，加键须同步加用例）。
 * PUBLIC_BASE_URL 是环境变量（G-92），不是 sys_config 键，不在白名单。
 */
const PUBLIC_CONFIG_KEYS = [
  // About.vue（get_general）：站点信息
  'logo', 'name', 'app_name', 'version', 'introduction', 'about', 'description', 'phone', 'service_phone',
  'email', 'wechat', 'wechat_service', 'address', 'icp', 'record_number', 'beian', 'copyright', 'icp_link',
  // Home.vue（/config/system）：轮播比例（N38）
  'banner_ratio',
];

// get_config/service 的消费键（OnlineService/AccountSecurity 读的是该专用端点的 JSON 值，不走本清单；
// 但 /get_config?type= 泛化端点同样按本清单过滤）
const SERVICE_CONFIG_KEY = 'service_config';

function isPublicConfigKey(key) {
  return PUBLIC_CONFIG_KEYS.includes(String(key)) || String(key) === SERVICE_CONFIG_KEY;
}

module.exports = { PUBLIC_CONFIG_KEYS, SERVICE_CONFIG_KEY, isPublicConfigKey };

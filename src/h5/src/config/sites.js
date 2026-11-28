/**
 * R11 多站点配置
 * 支持不同站点使用不同的域名、语言、币种等
 */

const sites = {
  // 主站（默认）——M34：旧默认 zh-CN/CNY/Asia-Shanghai 是复刻底库遗留，主站即墨西哥站
  // （运行时真实站点底座是 utils/sites.js 的 SITES.default=es-MX/MXN，本文件与它对齐）
  default: {
    name: 'Caja Misteriosa MX',
    domain: 'localhost',
    defaultLocale: 'es-MX',
    defaultCurrency: 'MXN',
    timezone: 'America/Mexico_City',
    theme: 'light',
    features: {
      blindBox: true,
      welfarePool: true,
      shop: true,
      ranking: true,
    },
  },
  // 日本站
  jp: {
    name: 'Japan Site',
    domain: 'jp.example.com',
    defaultLocale: 'ja-JP',
    defaultCurrency: 'JPY',
    timezone: 'Asia/Tokyo',
    theme: 'light',
    features: {
      blindBox: true,
      welfarePool: true,
      shop: true,
      ranking: true,
    },
  },
  // 英语站
  en: {
    name: 'English Site',
    domain: 'en.example.com',
    defaultLocale: 'en-US',
    defaultCurrency: 'USD',
    timezone: 'America/New_York',
    theme: 'light',
    features: {
      blindBox: true,
      welfarePool: true,
      shop: true,
      ranking: true,
    },
  },
};

/**
 * 根据域名获取站点配置
 */
export function getSiteByDomain(domain) {
  const hostname = domain?.split(':')[0] || 'localhost';
  
  if (hostname.includes('jp.')) return sites.jp;
  if (hostname.includes('en.')) return sites.en;
  
  return sites.default;
}

/**
 * 获取站点默认配置
 */
export function getSiteDefaults(siteKey = 'default') {
  const site = sites[siteKey] || sites.default;
  return {
    locale: site.defaultLocale,
    currency: site.defaultCurrency,
    timezone: site.timezone,
    theme: site.theme,
  };
}

export default sites;

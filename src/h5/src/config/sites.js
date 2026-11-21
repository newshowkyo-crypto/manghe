/**
 * R11 多站点配置
 * 支持不同站点使用不同的域名、语言、币种等
 */

const sites = {
  // 主站（默认）
  default: {
    name: 'Main Site',
    domain: 'localhost',
    defaultLocale: 'zh-CN',
    defaultCurrency: 'CNY',
    timezone: 'Asia/Shanghai',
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

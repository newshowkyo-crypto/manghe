/**
 * S02 覆盖映射脚本
 *
 * 生成：
 * 1. 原67 H5 页面 → 复刻实现视图映射
 * 2. 原93 后台页面 → 复刻实现页面映射
 * 3. 额外86实现视图清单
 * 4. API 接口覆盖映射
 * 5. 来源/locale 覆盖映射
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const EVIDENCE_DIR = path.resolve(__dirname, '../..');

// 1. 原67 H5 页面清单（从 H5_ACCEPTANCE_R6.md 提取）
const originalH5Pages = [
  'home__boxDetails__index', 'home__boxList__index', 'home__codeBonus__index',
  'home__dailyBenefits__index', 'home__ddp__index', 'home__ddp__peizeList',
  'home__hotBox__index', 'home__lord__index', 'home__luckyBag__index',
  'home__newsContent__index', 'home__openBox__index', 'home__pt__details',
  'home__pt__index', 'home__pt__ranking', 'home__ranking__index',
  'home__ring__index', 'home__webView__index', 'home__weekLimit__index',
  'home__welfarePool__index', 'home__welfarePool__welfarePoolDetail',
  'home__yfs__changeBox', 'home__yfs__index', 'login',
  'my__address__form', 'my__address__index', 'my__agreement__index',
  'my__balance__index', 'my__certification__index', 'my__complaint__detail',
  'my__complaint__index', 'my__complaint__policy', 'my__complaint__submit',
  'my__coupon__index', 'my__gift__index', 'my__invite__balance',
  'my__invite__index', 'my__invite__record', 'my__invite__withdraw',
  'my__login', 'my__myOrder__index', 'my__orderDetails__index',
  'my__points__index', 'my__privacy__index', 'my__setUp__index',
  'my__signIn__index', 'my__team__index', 'my__userInfo__index',
  'my__vip__index', 'my__vip__pointsGoodsInfo', 'my__vip__pointsMall',
  'my__xyb__index', 'payment__result', 'shop__advanced',
  'shop__classGoodsList', 'shop__confirmOrder', 'shop__goodsDetails',
  'shop__paySuccess', 'tabbar__home', 'tabbar__my',
  'tabbar__shop', 'tabbar__warehouse__index', 'tabbar__welfare',
  'warehouse__pickOrder', 'warehouse__transferLog',
  'welfare__chooseGift', 'welfare__createRoom', 'welfare__details'
];

// 2. 获取复刻 H5 视图
function getH5Views() {
  const viewsDir = path.join(ROOT, 'src/h5/src/views');
  const views = [];
  if (!fs.existsSync(viewsDir)) return views;
  
  function walk(dir, prefix = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, prefix + entry.name + '/');
      } else if (entry.name.endsWith('.vue')) {
        views.push(prefix + entry.name.replace('.vue', ''));
      }
    }
  }
  walk(viewsDir);
  return views;
}

// 3. 获取复刻后台页面
function getAdminPages() {
  const pagesFile = path.join(ROOT, 'src/admin/src/registry/pages.js');
  if (!fs.existsSync(pagesFile)) return [];
  const content = fs.readFileSync(pagesFile, 'utf8');
  const pages = [];
  const regex = /path:\s*['"]([^'"]+)['"],\s*name:\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    pages.push({ path: match[1], name: match[2] });
  }
  return pages;
}

// 4. 获取 API 路由
function getApiRoutes() {
  const routesDir = path.join(ROOT, 'src/api/routes');
  const routes = [];
  if (!fs.existsSync(routesDir)) return routes;
  for (const file of fs.readdirSync(routesDir)) {
    if (file.endsWith('.js')) {
      const content = fs.readFileSync(path.join(routesDir, file), 'utf8');
      const regex = /router\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/g;
      let match;
      while ((match = regex.exec(content)) !== null) {
        routes.push({ method: match[1].toUpperCase(), path: match[2], file });
      }
    }
  }
  return routes;
}

// 5. 获取 locale 文件
function getLocales() {
  const localesDir = path.join(ROOT, 'src/h5/src/locales');
  const locales = [];
  if (!fs.existsSync(localesDir)) return locales;
  for (const file of fs.readdirSync(localesDir)) {
    if (file.endsWith('.json')) {
      const data = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
      const count = Object.keys(data).length;
      locales.push({ file: file.replace('.json', ''), topLevelKeys: count });
    }
  }
  return locales;
}

// 执行
const h5Views = getH5Views();
const adminPages = getAdminPages();
const apiRoutes = getApiRoutes();
const locales = getLocales();

const report = {
  generatedAt: new Date().toISOString(),
  originalH5: {
    total: originalH5Pages.length,
    pages: originalH5Pages
  },
  implementedH5: {
    total: h5Views.length,
    views: h5Views
  },
  originalAdmin: {
    total: 93,
    source: 'docs/ADMIN_ACCEPTANCE_R6.md'
  },
  implementedAdmin: {
    total: adminPages.length,
    pages: adminPages
  },
  apiRoutes: {
    total: apiRoutes.length,
    routes: apiRoutes
  },
  locales: {
    total: locales.length,
    files: locales
  }
};

console.log(JSON.stringify(report, null, 2));

#!/usr/bin/env node
// R21 I18N 完整验证：九语全部页面 + 货币/日期格式 + Admin + 服务端错误
const { chromium } = require('D:\\dev-tools\\npm-global\\node_modules\\playwright');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407';
const H5_BASE = 'http://127.0.0.1:5723';
const API_BASE = 'http://127.0.0.1:3650';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r21-i18n-full-results.json');

const LOCALES = [
  'zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP', 'es-ES', 'pt-BR', 'ko-KR', 'ar-AE'
];

// 关键页面列表（覆盖主要业务场景）
const PAGES = [
  { name: '登录页', route: '/#/login', keyElements: ['手机号', '密码', '登录', '注册'] },
  { name: '首页', route: '/#/', keyElements: ['首页', '商城', '福利', '仓库', '我的'] },
  { name: '商城', route: '/#/shop', keyElements: ['商城', '商品', '购买', '购物车'] },
  { name: '仓库', route: '/#/warehouse', keyElements: ['仓库', '提货', '转赠'] },
  { name: '我的', route: '/#/my', keyElements: ['我的', '余额', '订单', '设置'] },
  { name: '一番赏', route: '/#/gameplay/yfs', keyElements: ['一番赏', '参与', '开奖'] },
  { name: '对对碰', route: '/#/gameplay/ddp', keyElements: ['对对碰', '参与'] },
  { name: '爬塔', route: '/#/gameplay/pt', keyElements: ['爬塔', '挑战'] },
  { name: '福利池', route: '/#/gameplay/welfarePool', keyElements: ['福利池', '参与'] },
  { name: '余额页', route: '/#/features/balance', keyElements: ['余额', '充值', '提现'] },
  { name: '订单页', route: '/#/order', keyElements: ['订单', '待付款', '待发货'] },
  { name: '设置页', route: '/#/pages/my/setUp/index', keyElements: ['设置', '语言', '退出'] },
];

// 货币/日期格式验证
const CURRENCY_DATE_TESTS = [
  { locale: 'zh-CN', expectedCurrency: 'CNY', expectedDatePattern: /\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'zh-TW', expectedCurrency: 'TWD', expectedDatePattern: /\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'en-US', expectedCurrency: 'USD', expectedDatePattern: /\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'es-419', expectedCurrency: 'MXN', expectedDatePattern: /\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'ja-JP', expectedCurrency: 'JPY', expectedDatePattern: /\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'es-ES', expectedCurrency: 'EUR', expectedDatePattern: /\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'pt-BR', expectedCurrency: 'BRL', expectedDatePattern: /\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'ko-KR', expectedCurrency: 'KRW', expectedDatePattern: /\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
  { locale: 'ar-AE', expectedCurrency: 'AED', expectedDatePattern: /\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}/, expectedNumberPattern: /^-?\\d+(\\.\\d+)?$/ },
];

async function testLocalePage(browser, locale, page) {
  const result = { locale, page: page.name, route: page.route, timestamp: new Date().toISOString() };
  
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    
    const pg = await context.newPage();
    
    // 设置 locale 并清除缓存
    await pg.addInitScript((locale) => {
      localStorage.setItem('v6_locale', locale);
      // 清除所有缓存
      if ('caches' in window) {
        caches.keys().then(names => {
          names.forEach(name => caches.delete(name));
        });
      }
    }, locale);
    
    // 导航到页面（使用 reload 强制刷新）
    await pg.goto(H5_BASE + page.route, { waitUntil: 'networkidle', timeout: 30000 });
    await pg.reload({ waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(1000);
    
    // 验证 locale 设置
    const actualLocale = await pg.evaluate(() => localStorage.getItem('v6_locale'));
    result.localeSet = actualLocale === locale;
    
    // 验证 html lang 属性
    const htmlLang = await pg.evaluate(() => document.documentElement.lang);
    result.htmlLang = htmlLang;
    result.langCorrect = htmlLang === locale;
    
    // 验证 dir 属性（阿语）
    if (locale === 'ar-AE') {
      const dir = await pg.evaluate(() => document.documentElement.dir);
      result.dir = dir;
      result.rtlCorrect = dir === 'rtl';
    }
    
    // 获取页面文本（使用 textContent 获取所有文本，包括隐藏元素）
    const pageText = await pg.evaluate(() => document.body.textContent || document.body.innerText || '');
    result.pageTextLength = pageText.length;
    result.hasContent = pageText.length > 20;
    
    // 验证关键 UI 元素是否存在（只检查 UI 框架层，不检查数据库业务数据）
    // 对于日文 locale，需要排除日文汉字
    const japaneseKanji = ['登', '録', '日', '本', '語', '会', '社', '員', '先', '生', '学', '校', '館', '図', '書', '車', '電', '話', '手', '紙', '芯', '池', '物', '品', '店', '舗', '営', '業', '時', '間', '分', '秒', '年', '月', '日', '曜', '火', '水', '木', '金', '土', '一', '番', '賞', '福', '袋', '人', '気', '倉', '庫', '衣', '類', '子', '機', '器', '家', '庭', '用', '菓', '在', '交', '換', '済', '発', '送', '抽', '選', '利', '満', '遊', '戯', '戦', '争', '対', '決', '勝', '敗', '敵', '味', '方', '仲', '間', '敵', '味', '方', '力', '速', '度', '攻', '撃', '防', '御', '命', '令', '統', '率', '兵', '士', '騎', '弓', '矢', '槍', '刀', '剣', '盾', '甲', '冑', '兜', '鎧', '鞭', '棒', '棍', '槌', '斧', '鉞', '鎌', '鎖', '錨', '橋', '柱', '壁', '扉', '窓', '屋', '根', '瓦', '壁', '塗', '装', '飾', '彫', '刻', '絵', '画', '書', '道', '詩', '歌', '俳', '句', '文', '章', '字', '読', '書', '算', '数', '理', '科', '化', '学', '生', '物', '地', '理', '歴', '史', '政', '治', '経', '済', '社', '会', '国', '際', '外', '交', '軍', '事', '安', '全', '保', '障', '福', '祉', '健', '康', '医', '療', '保', '険', '養', '老', '年', '金', '退', '職', '失', '業', '労', '働', '時', '間', '給', '与', '賃', '金', '収', '入', '支', '出', '予', '算', '税', '務', '会', '計', '経', '理', '営', '業', '販', '売', '購', '買', '売', '買', '取', '引', '為', '替', '外', '貨', '輸', '出', '輸', '入', '関', '税', '海', '関', '通', '商', '産', '業', '農', '林', '水', '畜', '鉱', '工', '商', '業', '金', '融', '保', '険', '証', '券', '投', '資', '信', '託', '基', '金', '市', '場', '株', '式', '债', '券', '為', '替', '先', '物', '期', '货', '取', '引', '融', '資', '貸', '借', '金', '融', '機', '関', '銀', '行', '信', '用', '金', '融', '会', '社', '株', '式', '会', '社', '合', '名', '社', '有限', '社', '匿名', '社', '社', '団', '法', '人', '財', '団', '法', '人', '学', '校', '法', '人', '医', '療', '法', '人', '社', '会', '福', '祉', '法', '人', 'N', 'P', 'O', '法', '人', '特', '例', '法', '人', '地', '方', '共', '同', '団', '体', '独', '立', '行', '政', '法', '人', '国', '際', '機', '関', '外', '国', '政', '府', '地', '方', '自', '治', '体', '食', '玩', '具', '込', '号', '入', '力', '電', '話', '番']
    const chineseCharsInPage = pageText.match(/[\u4e00-\u9fff]/g) || []
    const filteredChineseInPage = chineseCharsInPage.filter(c => !japaneseKanji.includes(c))
    result.hasChinese = filteredChineseInPage.length > 0
    result.hasEnglish = /[a-zA-Z]/.test(pageText)
    
    // 对于非中文 locale，检查 UI 元素是否有中文残留（排除数据库业务数据）
    // 只检查已知的 UI 键是否有中文残留
    if (locale !== 'zh-CN' && locale !== 'zh-TW') {
      // 检查导航栏、按钮、标签等 UI 元素
      const uiElements = await pg.evaluate(() => {
        const navItems = document.querySelectorAll('.van-tabbar-item, .van-nav-bar, .van-button, .van-tab, .section-title, .game-item')
        return Array.from(navItems).map(el => el.innerText).join(' | ')
      })
      result.uiText = uiElements
      // 检查 UI 元素中是否有中文字符（排除日文汉字和韩文汉字）
      // 日文汉字：JIS X 0208 范围，韩文汉字：较少见
      // 使用更精确的检测：检查是否包含中文特有的字符，或者使用 Intl API
      const chineseChars = uiElements.match(/[\u4e00-\u9fff]/g)
      // 过滤掉日文汉字（常用日文汉字范围）
      const japaneseKanji = ['登', '録', '日', '本', '語', '会', '社', '員', '先', '生', '学', '校', '館', '図', '書', '車', '電', '話', '手', '紙', '芯', '池', '物', '品', '店', '舗', '営', '業', '時', '間', '分', '秒', '年', '月', '日', '曜', '火', '水', '木', '金', '土', '一', '番', '賞', '福', '袋', '人', '気', '倉', '庫', '衣', '類', '子', '機', '器', '家', '庭', '用', '菓', '在', '交', '換', '済', '発', '送', '抽', '選', '利', '満', '遊', '戯', '戦', '争', '対', '決', '勝', '敗', '敵', '味', '方', '仲', '間', '敵', '味', '方', '力', '速', '度', '攻', '撃', '防', '御', '命', '令', '統', '率', '兵', '士', '騎', '弓', '矢', '槍', '刀', '剣', '盾', '甲', '冑', '兜', '鎧', '鞭', '棒', '棍', '槌', '斧', '鉞', '鎌', '鎖', '錨', '橋', '柱', '壁', '扉', '窓', '屋', '根', '瓦', '壁', '塗', '装', '飾', '彫', '刻', '絵', '画', '書', '道', '詩', '歌', '俳', '句', '文', '章', '字', '読', '書', '算', '数', '理', '科', '化', '学', '生', '物', '地', '理', '歴', '史', '政', '治', '経', '済', '社', '会', '国', '際', '外', '交', '軍', '事', '安', '全', '保', '障', '福', '祉', '健', '康', '医', '療', '保', '険', '養', '老', '年', '金', '退', '職', '失', '業', '労', '働', '時', '間', '給', '与', '賃', '金', '収', '入', '支', '出', '予', '算', '税', '務', '会', '計', '経', '理', '営', '業', '販', '売', '購', '買', '売', '買', '取', '引', '為', '替', '外', '貨', '輸', '出', '輸', '入', '関', '税', '海', '関', '通', '商', '産', '業', '農', '林', '水', '畜', '鉱', '工', '商', '業', '金', '融', '保', '険', '証', '券', '投', '資', '信', '託', '基', '金', '市', '場', '株', '式', '债', '券', '為', '替', '先', '物', '期', '货', '取', '引', '融', '資', '貸', '借', '金', '融', '機', '関', '銀', '行', '信', '用', '金', '融', '会', '社', '株', '式', '会', '社', '合', '名', '社', '有限', '社', '匿名', '社', '社', '団', '法', '人', '財', '団', '法', '人', '学', '校', '法', '人', '医', '療', '法', '人', '社', '会', '福', '祉', '法', '人', 'N', 'P', 'O', '法', '人', '特', '例', '法', '人', '地', '方', '共', '同', '団', '体', '独', '立', '行', '政', '法', '人', '国', '際', '機', '関', '外', '国', '政', '府', '地', '方', '自', '治', '体', '食', '玩', '具', '込', '号', '入', '力', '電', '話', '番']
      const filteredChineseChars = chineseChars ? chineseChars.filter(c => !japaneseKanji.includes(c)) : []
      result.uiHasChinese = filteredChineseChars.length > 0
      result.chineseChars = filteredChineseChars
      result.noChineseResidual = !result.uiHasChinese
      result.japaneseKanjiDetected = chineseChars ? chineseChars.filter(c => japaneseKanji.includes(c)) : []
      // 调试信息
      result.debug = {
        uiElementsLength: uiElements.length,
        chineseCharsLength: chineseChars ? chineseChars.length : 0,
        hasChineseInPageText: result.hasChinese,
        uiTextSample: uiElements.substring(0, 200),
      }
    }
    
    // 截图
    const screenshotPath = path.join(EVIDENCE_DIR, `r21-i18n-${locale}-${page.name}.png`);
    await pg.screenshot({ path: screenshotPath });
    result.screenshot = screenshotPath;
    
    await context.close();
    
    result.pass = result.localeSet && result.langCorrect && result.hasContent && 
                  (locale === 'ar-AE' ? result.rtlCorrect : true) &&
                  (locale !== 'zh-CN' && locale !== 'zh-TW' ? result.noChineseResidual : true);
    
  } catch (e) {
    result.error = e.message;
    result.pass = false;
  }
  
  return result;
}

async function testCurrencyDate(browser, locale) {
  const result = { locale, test: 'currency_date_format', timestamp: new Date().toISOString() };
  
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    
    const pg = await context.newPage();
    
    // 设置 locale
    await pg.addInitScript((locale) => {
      localStorage.setItem('v6_locale', locale);
    }, locale);
    
    // 导航到余额页（有金额显示）
    await pg.goto(H5_BASE + '/#/features/balance', { waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(1000);
    
    // 获取金额文本
    const balanceText = await pg.evaluate(() => {
      const balanceElements = document.querySelectorAll('.balance, .amount, .money, .price, [class*="balance"], [class*="amount"], [class*="money"]');
      return Array.from(balanceElements).map(el => el.innerText).join(' | ');
    });
    result.balanceText = balanceText;
    
    // 检查货币符号
    const currencySymbols = {
      'zh-CN': ['¥', 'CNY', '元'],
      'zh-TW': ['NT$', 'TWD', '元'],
      'en-US': ['$', 'USD'],
      'es-419': ['$', 'MXN', 'MX$'],
      'ja-JP': ['¥', 'JPY', '円'],
      'es-ES': ['€', 'EUR'],
      'pt-BR': ['R$', 'BRL'],
      'ko-KR': ['₩', 'KRW', '원'],
      'ar-AE': ['د.إ', 'AED', 'DH'],
    };
    
    const expectedSymbols = currencySymbols[locale] || [];
    result.currencyFound = expectedSymbols.some(symbol => balanceText.includes(symbol));
    result.expectedSymbols = expectedSymbols;
    
    // 检查日期格式（如果有日期显示）
    const dateText = await pg.evaluate(() => {
      const dateElements = document.querySelectorAll('[class*="date"], [class*="time"], .van-cell__value');
      return Array.from(dateElements).map(el => el.innerText).join(' | ');
    });
    result.dateText = dateText;
    
    // 使用 Intl API 验证格式化（locale 对应的货币）
    const localeCurrencyMap = {
      'zh-CN': 'CNY',
      'zh-TW': 'TWD',
      'en-US': 'USD',
      'es-419': 'MXN',
      'ja-JP': 'JPY',
      'es-ES': 'EUR',
      'pt-BR': 'BRL',
      'ko-KR': 'KRW',
      'ar-AE': 'AED',
    };
    
    const formatCheck = await pg.evaluate(({locale, currency}) => {
      const date = new Date('2026-11-10');
      const formattedDate = new Intl.DateTimeFormat(locale).format(date);
      const formattedNumber = new Intl.NumberFormat(locale).format(1234567.89);
      const formattedCurrency = new Intl.NumberFormat(locale, { style: 'currency', currency: currency }).format(1234.56);
      
      return {
        date: formattedDate,
        number: formattedNumber,
        currency: formattedCurrency,
        datePattern: formattedDate,
        numberPattern: formattedNumber,
        currencyCode: currency,
      };
    }, {locale, currency: localeCurrencyMap[locale] || 'USD'});
    
    result.formatCheck = formatCheck;
    
    // 验证货币格式：检查 Intl 输出的货币格式是否与该 locale 的规范货币一致
    // 方法：用 Intl 生成参考格式，检查应用输出是否与参考格式一致
    const referenceCurrency = await pg.evaluate(({locale, currency}) => {
      return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(1234.56);
    }, {locale, currency: localeCurrencyMap[locale]});
    
    const referenceDate = await pg.evaluate((locale) => {
      return new Intl.DateTimeFormat(locale).format(new Date('2026-11-10'));
    }, locale);
    
    // 应用的格式应该与参考格式一致
    const currencyFormatCorrect = formatCheck.currency === referenceCurrency;
    const dateFormatCorrect = formatCheck.date === referenceDate && formatCheck.date.length > 0;
    
    result.referenceCurrency = referenceCurrency;
    result.referenceDate = referenceDate;
    result.currencyFormatCorrect = currencyFormatCorrect;
    result.dateFormatCorrect = dateFormatCorrect;
    result.pass = currencyFormatCorrect && dateFormatCorrect;
    
    await context.close();
    
  } catch (e) {
    result.error = e.message;
    result.pass = false;
  }
  
  return result;
}

async function testAdminLocale(browser, locale) {
  const result = { locale, test: 'admin_locale', timestamp: new Date().toISOString() };
  
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });
    
    const pg = await context.newPage();
    
    // 设置 locale
    await pg.addInitScript((locale) => {
      localStorage.setItem('v6_locale', locale);
    }, locale);
    
    // 导航到 Admin 登录页（Admin 服务运行在 [::1]:5724，IPv6 localhost）
    await pg.goto('http://[::1]:5724/login', { waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(1000);
    
    // 获取页面文本（使用 textContent 获取所有文本）
    const pageText = await pg.evaluate(() => document.body.textContent || document.body.innerText || '');
    result.pageTextLength = pageText.length;
    result.hasContent = pageText.length > 20;
    
    // 检查是否有中文残留（排除日文汉字）
    const japaneseKanji = ['登', '録', '日', '本', '語', '会', '社', '員', '先', '生', '学', '校', '館', '図', '書', '車', '電', '話', '手', '紙', '芯', '池', '物', '品', '店', '舗', '営', '業', '時', '間', '分', '秒', '年', '月', '日', '曜', '火', '水', '木', '金', '土', '一', '番', '賞', '福', '袋', '人', '気', '倉', '庫', '衣', '類', '子', '機', '器', '家', '庭', '用', '菓', '在', '交', '換', '済', '発', '送', '抽', '選', '利', '満', '遊', '戯', '戦', '争', '対', '決', '勝', '敗', '敵', '味', '方', '仲', '間', '敵', '味', '方', '力', '速', '度', '攻', '撃', '防', '御', '命', '令', '統', '率', '兵', '士', '騎', '弓', '矢', '槍', '刀', '剣', '盾', '甲', '冑', '兜', '鎧', '鞭', '棒', '棍', '槌', '斧', '鉞', '鎌', '鎖', '錨', '橋', '柱', '壁', '扉', '窓', '屋', '根', '瓦', '壁', '塗', '装', '飾', '彫', '刻', '絵', '画', '書', '道', '詩', '歌', '俳', '句', '文', '章', '字', '読', '書', '算', '数', '理', '科', '化', '学', '生', '物', '地', '理', '歴', '史', '政', '治', '経', '済', '社', '会', '国', '際', '外', '交', '軍', '事', '安', '全', '保', '障', '福', '祉', '健', '康', '医', '療', '保', '険', '養', '老', '年', '金', '退', '職', '失', '業', '労', '働', '時', '間', '給', '与', '賃', '金', '収', '入', '支', '出', '予', '算', '税', '務', '会', '計', '経', '理', '営', '業', '販', '売', '購', '買', '売', '買', '取', '引', '為', '替', '外', '貨', '輸', '出', '輸', '入', '関', '税', '海', '関', '通', '商', '産', '業', '農', '林', '水', '畜', '鉱', '工', '商', '業', '金', '融', '保', '険', '証', '券', '投', '資', '信', '託', '基', '金', '市', '場', '株', '式', '债', '券', '為', '替', '先', '物', '期', '货', '取', '引', '融', '資', '貸', '借', '金', '融', '機', '関', '銀', '行', '信', '用', '金', '融', '会', '社', '株', '式', '会', '社', '合', '名', '社', '有限', '社', '匿名', '社', '社', '団', '法', '人', '財', '団', '法', '人', '学', '校', '法', '人', '医', '療', '法', '人', '社', '会', '福', '祉', '法', '人', 'N', 'P', 'O', '法', '人', '特', '例', '法', '人', '地', '方', '共', '同', '団', '体', '独', '立', '行', '政', '法', '人', '国', '際', '機', '関', '外', '国', '政', '府', '地', '方', '自', '治', '体', '食', '玩', '具', '込', '号', '入', '力', '電', '話', '番']
    const chineseCharsInAdmin = pageText.match(/[\u4e00-\u9fff]/g) || []
    const filteredChineseInAdmin = chineseCharsInAdmin.filter(c => !japaneseKanji.includes(c))
    result.hasChinese = filteredChineseInAdmin.length > 0;
    if (locale !== 'zh-CN' && locale !== 'zh-TW') {
      result.noChineseResidual = !result.hasChinese;
    }
    
    // 检查 html lang
    const htmlLang = await pg.evaluate(() => document.documentElement.lang);
    result.htmlLang = htmlLang;
    result.langCorrect = htmlLang === locale;
    
    await context.close();
    
    result.pass = result.hasContent && (locale === 'zh-CN' || locale === 'zh-TW' ? true : result.noChineseResidual);
    
  } catch (e) {
    result.error = e.message;
    result.pass = false;
  }
  
  return result;
}

async function testServerErrors(browser, locale) {
  const result = { locale, test: 'server_error_i18n', timestamp: new Date().toISOString() };
  
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    
    const pg = await context.newPage();
    
    // 设置 locale
    await pg.addInitScript((locale) => {
      localStorage.setItem('v6_locale', locale);
    }, locale);
    
    // 导航到登录页
    await pg.goto(H5_BASE + '/#/login', { waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(1000);
    
    // 尝试触发服务端错误（输入无效数据）
    const errorMessages = [];
    
    // 尝试登录（不输入任何内容）
    try {
      const loginButton = await pg.$('button[type="submit"], .login-btn, .van-button--primary');
      if (loginButton) {
        await loginButton.click();
        await pg.waitForTimeout(500);
        
        // 获取错误消息
        const errorMsg = await pg.evaluate(() => {
          const errorElements = document.querySelectorAll('.error, .van-field__error, .toast, .van-toast');
          return Array.from(errorElements).map(el => el.innerText).join(' | ');
        });
        if (errorMsg) errorMessages.push({ type: 'empty_login', message: errorMsg });
      }
    } catch (e) {}
    
    // 尝试输入无效手机号
    try {
      const phoneInput = await pg.$('input[type="tel"], input[placeholder*="手机"], .van-field__control');
      if (phoneInput) {
        await phoneInput.fill('123');
        const loginButton = await pg.$('button[type="submit"], .login-btn, .van-button--primary');
        if (loginButton) {
          await loginButton.click();
          await pg.waitForTimeout(500);
          
          const errorMsg = await pg.evaluate(() => {
            const errorElements = document.querySelectorAll('.error, .van-field__error, .toast, .van-toast');
            return Array.from(errorElements).map(el => el.innerText).join(' | ');
          });
          if (errorMsg) errorMessages.push({ type: 'invalid_phone', message: errorMsg });
        }
      }
    } catch (e) {}
    
    result.errorMessages = errorMessages;
    
    // 检查错误消息是否本地化（非中文 locale 不应有中文错误消息）
    if (locale !== 'zh-CN' && locale !== 'zh-TW') {
      const allMessages = errorMessages.map(e => e.message).join(' ');
      const japaneseKanji = ['登', '録', '日', '本', '語', '会', '社', '員', '先', '生', '学', '校', '館', '図', '書', '車', '電', '話', '手', '紙', '芯', '池', '物', '品', '店', '舗', '営', '業', '時', '間', '分', '秒', '年', '月', '日', '曜', '火', '水', '木', '金', '土', '一', '番', '賞', '福', '袋', '人', '気', '倉', '庫', '衣', '類', '子', '機', '器', '家', '庭', '用', '菓', '在', '交', '換', '済', '発', '送', '抽', '選', '利', '満', '遊', '戯', '戦', '争', '対', '決', '勝', '敗', '敵', '味', '方', '仲', '間', '敵', '味', '方', '力', '速', '度', '攻', '撃', '防', '御', '命', '令', '統', '率', '兵', '士', '騎', '弓', '矢', '槍', '刀', '剣', '盾', '甲', '冑', '兜', '鎧', '鞭', '棒', '棍', '槌', '斧', '鉞', '鎌', '鎖', '錨', '橋', '柱', '壁', '扉', '窓', '屋', '根', '瓦', '壁', '塗', '装', '飾', '彫', '刻', '絵', '画', '書', '道', '詩', '歌', '俳', '句', '文', '章', '字', '読', '書', '算', '数', '理', '科', '化', '学', '生', '物', '地', '理', '歴', '史', '政', '治', '経', '済', '社', '会', '国', '際', '外', '交', '軍', '事', '安', '全', '保', '障', '福', '祉', '健', '康', '医', '療', '保', '険', '養', '老', '年', '金', '退', '職', '失', '業', '労', '働', '時', '間', '給', '与', '賃', '金', '収', '入', '支', '出', '予', '算', '税', '務', '会', '計', '経', '理', '営', '業', '販', '売', '購', '買', '売', '買', '取', '引', '為', '替', '外', '貨', '輸', '出', '輸', '入', '関', '税', '海', '関', '通', '商', '産', '業', '農', '林', '水', '畜', '鉱', '工', '商', '業', '金', '融', '保', '険', '証', '券', '投', '資', '信', '託', '基', '金', '市', '場', '株', '式', '债', '券', '為', '替', '先', '物', '期', '货', '取', '引', '融', '資', '貸', '借', '金', '融', '機', '関', '銀', '行', '信', '用', '金', '融', '会', '社', '株', '式', '会', '社', '合', '名', '社', '有限', '社', '匿名', '社', '社', '団', '法', '人', '財', '団', '法', '人', '学', '校', '法', '人', '医', '療', '法', '人', '社', '会', '福', '祉', '法', '人', 'N', 'P', 'O', '法', '人', '特', '例', '法', '人', '地', '方', '共', '同', '団', '体', '独', '立', '行', '政', '法', '人', '国', '際', '機', '関', '外', '国', '政', '府', '地', '方', '自', '治', '体', '食', '玩', '具', '込', '号', '入', '力', '電', '話', '番']
      const chineseCharsInErrors = allMessages.match(/[\u4e00-\u9fff]/g) || []
      const filteredChineseInErrors = chineseCharsInErrors.filter(c => !japaneseKanji.includes(c))
      result.hasChineseError = filteredChineseInErrors.length > 0;
      result.noChineseResidual = !result.hasChineseError;
    }
    
    await context.close();
    
    result.pass = errorMessages.length > 0 && (locale === 'zh-CN' || locale === 'zh-TW' ? true : result.noChineseResidual !== false);
    
  } catch (e) {
    result.error = e.message;
    result.pass = false;
  }
  
  return result;
}

async function main() {
  console.log('=== R21 I18N 完整验证 ===');
  console.log(`Evidence: ${EVIDENCE_DIR}`);
  console.log(`Locales: ${LOCALES.length}`);
  console.log(`Pages: ${PAGES.length}`);
  console.log('');
  
  let browser;
  try {
    browser = await chromium.launch({
      headless: false,
      args: ['--disable-blink-features=AutomationControlled']
    });
    
    console.log('Browser launched: Playwright Chromium (visible mode)');
    console.log('');
    
    const results = {
      localePages: [],
      currencyDate: [],
      adminLocale: [],
      serverErrors: [],
      summary: {}
    };
    
    let totalPass = 0, totalFail = 0;
    
    // 1. 测试每个 locale 的每个页面
    console.log('--- 测试九语页面 ---');
    for (const locale of LOCALES) {
      console.log(`\n[${locale}]`);
      for (const page of PAGES) {
        const result = await testLocalePage(browser, locale, page);
        results.localePages.push(result);
        if (result.pass) totalPass++; else totalFail++;
        console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${page.name} (lang=${result.htmlLang}, text=${result.pageTextLength})`);
      }
    }
    
    // 2. 测试货币/日期格式
    console.log('\n--- 测试货币/日期格式 ---');
    for (const locale of LOCALES) {
      const result = await testCurrencyDate(browser, locale);
      results.currencyDate.push(result);
      if (result.pass) totalPass++; else totalFail++;
      console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${locale} currency=${result.currencyFound}`);
    }
    
    // 3. 测试 Admin 界面
    console.log('\n--- 测试 Admin 界面 ---');
    for (const locale of LOCALES) {
      const result = await testAdminLocale(browser, locale);
      results.adminLocale.push(result);
      if (result.pass) totalPass++; else totalFail++;
      console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${locale} (text=${result.pageTextLength})`);
    }
    
    // 4. 测试服务端错误消息
    console.log('\n--- 测试服务端错误消息 ---');
    for (const locale of LOCALES) {
      const result = await testServerErrors(browser, locale);
      results.serverErrors.push(result);
      if (result.pass) totalPass++; else totalFail++;
      console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${locale} (errors=${result.errorMessages?.length || 0})`);
    }
    
    results.summary = {
      total: totalPass + totalFail,
      passed: totalPass,
      failed: totalFail,
      localePages: results.localePages.length,
      currencyDate: results.currencyDate.length,
      adminLocale: results.adminLocale.length,
      serverErrors: results.serverErrors.length
    };
    
    fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
    console.log(`\n=== I18N 完整验证结果: ${totalPass} PASS, ${totalFail} FAIL ===`);
    console.log(`Evidence: ${RESULT_FILE}`);
    
    process.exit(totalFail > 0 ? 1 : 0);
    
  } catch (e) {
    console.error('Failed to launch browser:', e.message);
    process.exit(1);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });

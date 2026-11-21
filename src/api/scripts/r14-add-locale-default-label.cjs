#!/usr/bin/env node
/**
 * 添加 locale.default_label 键到所有语言
 */

const fs = require('fs');
const path = require('path');

const localesDir = path.resolve(__dirname, '../../h5/src/locales');

const translations = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'en-US': 'English',
  'ja-JP': '日本語',
  'ko-KR': '한국어',
  'es-ES': 'Español',
  'es-419': 'Español',
  'pt-BR': 'Português',
  'ar-AE': 'العربية',
};

for (const [lang, value] of Object.entries(translations)) {
  const filePath = path.join(localesDir, lang + '.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!data.locale) data.locale = {};
  data.locale.default_label = value;
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  console.log('Updated ' + lang);
}

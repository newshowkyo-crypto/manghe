#!/usr/bin/env node
/**
 * 为所有 locale 文件添加 E04 多站点相关键
 */

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../src/locales');

const E04_KEYS = {
  'zh-CN': {
    site: {
      select_title: '选择站点',
    },
    locale: {
      select_title: '选择语言',
    },
    region: {
      title: '地区设置',
      current: '当前地区',
      change: '切换地区',
      auto: '自动检测',
    },
  },
  'zh-TW': {
    site: {
      select_title: '選擇站點',
    },
    locale: {
      select_title: '選擇語言',
    },
    region: {
      title: '地區設定',
      current: '目前地區',
      change: '切換地區',
      auto: '自動偵測',
    },
  },
  'en-US': {
    site: {
      select_title: 'Select Site',
    },
    locale: {
      select_title: 'Select Language',
    },
    region: {
      title: 'Region Settings',
      current: 'Current Region',
      change: 'Change Region',
      auto: 'Auto Detect',
    },
  },
  'es-419': {
    site: {
      select_title: 'Seleccionar Sitio',
    },
    locale: {
      select_title: 'Seleccionar Idioma',
    },
    region: {
      title: 'Configuración de Región',
      current: 'Región Actual',
      change: 'Cambiar Región',
      auto: 'Detección Automática',
    },
  },
  'es-ES': {
    site: {
      select_title: 'Seleccionar Sitio',
    },
    locale: {
      select_title: 'Seleccionar Idioma',
    },
    region: {
      title: 'Configuración de Región',
      current: 'Región Actual',
      change: 'Cambiar Región',
      auto: 'Detección Automática',
    },
  },
  'pt-BR': {
    site: {
      select_title: 'Selecionar Site',
    },
    locale: {
      select_title: 'Selecionar Idioma',
    },
    region: {
      title: 'Configurações de Região',
      current: 'Região Atual',
      change: 'Alterar Região',
      auto: 'Detecção Automática',
    },
  },
  'ko-KR': {
    site: {
      select_title: '사이트 선택',
    },
    locale: {
      select_title: '언어 선택',
    },
    region: {
      title: '지역 설정',
      current: '현재 지역',
      change: '지역 변경',
      auto: '자동 감지',
    },
  },
  'ja-JP': {
    site: {
      select_title: 'サイトを選択',
    },
    locale: {
      select_title: '言語を選択',
    },
    region: {
      title: '地域設定',
      current: '現在の地域',
      change: '地域を変更',
      auto: '自動検出',
    },
  },
  'ar-AE': {
    site: {
      select_title: 'اختيار الموقع',
    },
    locale: {
      select_title: 'اختيار اللغة',
    },
    region: {
      title: 'إعدادات المنطقة',
      current: 'المنطقة الحالية',
      change: 'تغيير المنطقة',
      auto: 'الكشف التلقائي',
    },
  },
};

// 处理每个 locale 文件
for (const locale of Object.keys(E04_KEYS)) {
  const filepath = path.join(LOCALES_DIR, `${locale}.json`);
  
  if (!fs.existsSync(filepath)) {
    console.log(`⚠️  ${locale}.json 不存在，跳过`);
    continue;
  }

  const content = JSON.parse(fs.readFileSync(filepath, 'utf-8'));
  
  // 添加 E04 键
  content.site = E04_KEYS[locale].site;
  content.locale = E04_KEYS[locale].locale;
  content.region = E04_KEYS[locale].region;
  
  // 写回文件（保持格式）
  fs.writeFileSync(filepath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
  console.log(`✅ ${locale}.json 已更新`);
}

console.log('\n✅ 所有 locale 文件已添加 E04 键');

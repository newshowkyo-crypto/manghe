#!/usr/bin/env node
/**
 * R11 E01: 补齐 nav 中未翻译的项
 */
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../src/locales');

const MAPS = {
  'pt-BR': {
    'nav.vip': 'Central VIP',
    'nav.points_mall': 'Loja de pontos',
    'nav.box_list': 'Todas as caixas',
    'nav.lucky_bag': 'Saco da sorte',
    'nav.ring': 'Prêmio da arena',
    'nav.ddp': 'Combinação',
    'nav.lord': 'Prêmio do lord',
    'nav.pt': 'Escalada da torre',
    'nav.hot_box': 'Recomendações quentes',
    'nav.yfs': 'Prêmio Ichiban',
    'nav.invite_record': 'Registros de saque',
    'nav.certification': 'Verificação de identidade',
    'nav.welfare_pool_detail': 'Detalhes do pool de benefícios',
    'nav.daily_benefits': 'Recompensas diárias',
    'nav.week_limit': 'Limitado semanal',
    'nav.ranking': 'Classificação',
  },
  'ko-KR': {
    'nav.vip': 'VIP 센터',
    'nav.points_mall': '포인트 몰',
    'nav.box_list': '모든 상자',
    'nav.lucky_bag': '럭키백',
    'nav.ring': '아레나 상품',
    'nav.ddp': '매치-페어',
    'nav.lord': '로드 상품',
    'nav.pt': '타워 클라임',
    'nav.hot_box': '인기 추천',
    'nav.yfs': '일번 프라이즈',
    'nav.invite_record': '출금 기록',
    'nav.certification': '신원 확인',
    'nav.welfare_pool_detail': '복지 풀 세부 정보',
    'nav.daily_benefits': '일일 보상',
    'nav.week_limit': '주간 한정',
    'nav.ranking': '랭킹',
  },
  'ar-AE': {
    'nav.vip': 'مركز VIP',
    'nav.points_mall': 'متجر النقاط',
    'nav.box_list': 'جميع الصناديق',
    'nav.lucky_bag': 'حقيبة الحظ',
    'nav.ring': 'جائزة الساحة',
    'nav.ddp': 'مطابقة-زوج',
    'nav.lord': 'جائزة اللورد',
    'nav.pt': 'تسلق البرج',
    'nav.hot_box': 'توصيات ساخنة',
    'nav.yfs': 'جائزة إيتشيبان',
    'nav.invite_record': 'سجلات السحب',
    'nav.certification': 'التحقق من الهوية',
    'nav.welfare_pool_detail': 'تفاصيل مجمع الرفاهية',
    'nav.daily_benefits': 'المكافآت اليومية',
    'nav.week_limit': 'محدود أسبوعي',
    'nav.ranking': 'الترتيب',
  },
};

for (const [locale, map] of Object.entries(MAPS)) {
  const p = path.join(LOCALES_DIR, locale + '.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  let replaced = 0;
  for (const [keyPath, value] of Object.entries(map)) {
    const parts = keyPath.split('.');
    let obj = j;
    for (let i = 0; i < parts.length - 1; i++) {
      obj = obj[parts[i]];
      if (!obj) break;
    }
    if (obj) {
      obj[parts[parts.length - 1]] = value;
      replaced++;
    }
  }
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  console.log(`${locale}: replaced=${replaced}`);
}

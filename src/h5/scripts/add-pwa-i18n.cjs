#!/usr/bin/env node
/**
 * 为所有 locale 文件添加 PWA 相关键
 */

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../src/locales');

const PWA_KEYS = {
  'zh-CN': {
    pwa: {
      install_title: '安装 V6MAX',
      install_message: '将 V6MAX 安装到您的设备，随时随地享受服务',
      install_step1: '点击底部"分享"按钮',
      install_step2: '选择"添加到主屏幕"',
      install_step3: '确认添加',
      install_now: '立即安装',
      install_later: '稍后',
      update_title: '发现新版本',
      update_message: '新版本已准备好，建议立即更新以获得更好的体验',
      update_now: '立即更新',
      update_later: '稍后',
      offline_title: '离线模式',
      offline_message: '您当前处于离线状态，部分功能可能无法使用',
      offline_retry: '重试连接',
      offline_home: '返回首页',
    },
  },
  'zh-TW': {
    pwa: {
      install_title: '安裝 V6MAX',
      install_message: '將 V6MAX 安裝到您的裝置，隨時隨地享受服務',
      install_step1: '點擊底部"分享"按鈕',
      install_step2: '選擇"加入主畫面"',
      install_step3: '確認加入',
      install_now: '立即安裝',
      install_later: '稍後',
      update_title: '發現新版本',
      update_message: '新版本已準備好，建議立即更新以獲得更好的體驗',
      update_now: '立即更新',
      update_later: '稍後',
      offline_title: '離線模式',
      offline_message: '您目前處於離線狀態，部分功能可能無法使用',
      offline_retry: '重試連線',
      offline_home: '返回首頁',
    },
  },
  'en-US': {
    pwa: {
      install_title: 'Install V6MAX',
      install_message: 'Install V6MAX to your device and enjoy services anytime',
      install_step1: 'Tap the "Share" button at the bottom',
      install_step2: 'Select "Add to Home Screen"',
      install_step3: 'Confirm to add',
      install_now: 'Install Now',
      install_later: 'Later',
      update_title: 'New Version Available',
      update_message: 'A new version is ready. Update now for the best experience.',
      update_now: 'Update Now',
      update_later: 'Later',
      offline_title: 'Offline Mode',
      offline_message: 'You are currently offline. Some features may be unavailable.',
      offline_retry: 'Retry Connection',
      offline_home: 'Go Home',
    },
  },
  'es-419': {
    pwa: {
      install_title: 'Instalar V6MAX',
      install_message: 'Instala V6MAX en tu dispositivo y disfruta del servicio en cualquier momento',
      install_step1: 'Toca el botón "Compartir" en la parte inferior',
      install_step2: 'Selecciona "Añadir a la pantalla de inicio"',
      install_step3: 'Confirma la adición',
      install_now: 'Instalar Ahora',
      install_later: 'Más tarde',
      update_title: 'Nueva Versión Disponible',
      update_message: 'Hay una nueva versión lista. Actualiza ahora para una mejor experiencia.',
      update_now: 'Actualizar Ahora',
      update_later: 'Más tarde',
      offline_title: 'Modo Sin Conexión',
      offline_message: 'Actualmente estás sin conexión. Algunas funciones pueden no estar disponibles.',
      offline_retry: 'Reintentar Conexión',
      offline_home: 'Ir al Inicio',
    },
  },
  'es-ES': {
    pwa: {
      install_title: 'Instalar V6MAX',
      install_message: 'Instala V6MAX en tu dispositivo y disfruta del servicio en cualquier momento',
      install_step1: 'Toca el botón "Compartir" en la parte inferior',
      install_step2: 'Selecciona "Añadir a la pantalla de inicio"',
      install_step3: 'Confirma la adición',
      install_now: 'Instalar Ahora',
      install_later: 'Más tarde',
      update_title: 'Nueva Versión Disponible',
      update_message: 'Hay una nueva versión lista. Actualiza ahora para una mejor experiencia.',
      update_now: 'Actualizar Ahora',
      update_later: 'Más tarde',
      offline_title: 'Modo Sin Conexión',
      offline_message: 'Actualmente estás sin conexión. Algunas funciones pueden no estar disponibles.',
      offline_retry: 'Reintentar Conexión',
      offline_home: 'Ir al Inicio',
    },
  },
  'pt-BR': {
    pwa: {
      install_title: 'Instalar V6MAX',
      install_message: 'Instale o V6MAX no seu dispositivo e aproveite os serviços a qualquer momento',
      install_step1: 'Toque no botão "Compartilhar" na parte inferior',
      install_step2: 'Selecione "Adicionar à tela inicial"',
      install_step3: 'Confirme a adição',
      install_now: 'Instalar Agora',
      install_later: 'Mais tarde',
      update_title: 'Nova Versão Disponível',
      update_message: 'Uma nova versão está pronta. Atualize agora para uma melhor experiência.',
      update_now: 'Atualizar Agora',
      update_later: 'Mais tarde',
      offline_title: 'Modo Offline',
      offline_message: 'Você está atualmente offline. Alguns recursos podem estar indisponíveis.',
      offline_retry: 'Tentar Novamente',
      offline_home: 'Ir para o Início',
    },
  },
  'ko-KR': {
    pwa: {
      install_title: 'V6MAX 설치',
      install_message: 'V6MAX를 기기에 설치하고 언제든지 서비스를 이용하세요',
      install_step1: '하단의 "공유" 버튼을 누르세요',
      install_step2: '"홈 화면에 추가"를 선택하세요',
      install_step3: '추가를 확인하세요',
      install_now: '지금 설치',
      install_later: '나중에',
      update_title: '새 버전 출시',
      update_message: '새 버전이 준비되었습니다. 최고의 경험을 위해 지금 업데이트하세요.',
      update_now: '지금 업데이트',
      update_later: '나중에',
      offline_title: '오프라인 모드',
      offline_message: '현재 오프라인 상태입니다. 일부 기능을 사용할 수 없습니다.',
      offline_retry: '다시 시도',
      offline_home: '홈으로 이동',
    },
  },
  'ja-JP': {
    pwa: {
      install_title: 'V6MAX をインストール',
      install_message: 'V6MAX をデバイスにインストールして、いつでもサービスを利用しましょう',
      install_step1: '下部の「共有」ボタンをタップ',
      install_step2: '「ホーム画面に追加」を選択',
      install_step3: '追加を確認',
      install_now: '今すぐインストール',
      install_later: '後で',
      update_title: '新バージョン登場',
      update_message: '新バージョンが準備できました。より良い体験のために今すぐ更新してください。',
      update_now: '今すぐ更新',
      update_later: '後で',
      offline_title: 'オフラインモード',
      offline_message: '現在オフラインです。一部の機能が利用できない場合があります。',
      offline_retry: '再接続',
      offline_home: 'ホームへ',
    },
  },
  'ar-AE': {
    pwa: {
      install_title: 'تثبيت V6MAX',
      install_message: 'قم بتثبيت V6MAX على جهازك واستمتع بالخدمات في أي وقت',
      install_step1: 'اضغط على زر "مشاركة" في الأسفل',
      install_step2: 'اختر "إضافة إلى الشاشة الرئيسية"',
      install_step3: 'تأكيد الإضافة',
      install_now: 'تثبيت الآن',
      install_later: 'لاحقاً',
      update_title: 'إصدار جديد متاح',
      update_message: 'إصدار جديد جاهز. قم بالتحديث الآن للحصول على أفضل تجربة.',
      update_now: 'تحديث الآن',
      update_later: 'لاحقاً',
      offline_title: 'وضع عدم الاتصال',
      offline_message: 'أنت غير متصل حالياً. قد لا تكون بعض الميزات متاحة.',
      offline_retry: 'إعادة المحاولة',
      offline_home: 'الانتقال إلى الرئيسية',
    },
  },
};

// 处理每个 locale 文件
for (const locale of Object.keys(PWA_KEYS)) {
  const filepath = path.join(LOCALES_DIR, `${locale}.json`);
  
  if (!fs.existsSync(filepath)) {
    console.log(`⚠️  ${locale}.json 不存在，跳过`);
    continue;
  }

  const content = JSON.parse(fs.readFileSync(filepath, 'utf-8'));
  
  // 添加 PWA 键
  content.pwa = PWA_KEYS[locale].pwa;
  
  // 写回文件（保持格式）
  fs.writeFileSync(filepath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
  console.log(`✅ ${locale}.json 已更新`);
}

console.log('\n✅ 所有 locale 文件已添加 PWA 键');

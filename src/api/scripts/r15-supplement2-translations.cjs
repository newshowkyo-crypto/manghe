#!/usr/bin/env node
/**
 * R15-P1-05: 第二轮补充翻译 - 处理剩余 637 个条目
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../h5/src/locales');
const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);

const MAIN_DICT = require('./r15-i18n-dictionary.cjs');
const SUPPLEMENT1 = require('./r15-supplement-translations.cjs').SUPPLEMENT || {};

// 第二轮补充 - 处理剩余 637 个条目
const SUPPLEMENT2 = {
  // 导航/短文本
  'Web': { 'pt-BR': 'Web', 'ko-KR': '웹', 'ar-AE': 'ويب' },
  'News': { 'pt-BR': 'Notícias', 'ko-KR': '뉴스', 'ar-AE': 'أخبار' },
  'Home': { 'pt-BR': 'Início', 'ko-KR': '홈', 'ar-AE': 'الرئيسية' },
  'Me': { 'pt-BR': 'Eu', 'ko-KR': '나', 'ar-AE': 'حسابي' },
  'More': { 'pt-BR': 'Mais', 'ko-KR': '더보기', 'ar-AE': 'المزيد' },
  'All': { 'pt-BR': 'Todos', 'ko-KR': '전체', 'ar-AE': 'الكل' },
  'None': { 'pt-BR': 'Nenhum', 'ko-KR': '없음', 'ar-AE': 'لا شيء' },
  
  // 登录切换
  'Use phone': { 'pt-BR': 'Usar telefone', 'ko-KR': '전화 사용', 'ar-AE': 'استخدام الهاتف' },
  'Use password': { 'pt-BR': 'Usar senha', 'ko-KR': '비밀번호 사용', 'ar-AE': 'استخدام كلمة المرور' },
  'Use code': { 'pt-BR': 'Usar código', 'ko-KR': '코드 사용', 'ar-AE': 'استخدام الرمز' },
  'and': { 'pt-BR': 'e', 'ko-KR': '및', 'ar-AE': 'و' },
  'Sending...': { 'pt-BR': 'Enviando...', 'ko-KR': '전송 중...', 'ar-AE': 'جارٍ الإرسال...' },
  'Invite Code': { 'pt-BR': 'Código de convite', 'ko-KR': '초대 코드', 'ar-AE': 'رمز الدعوة' },
  
  // 支付方式
  'Stripe': { 'pt-BR': 'Stripe', 'ko-KR': 'Stripe', 'ar-AE': 'Stripe' },
  'PayPal': { 'pt-BR': 'PayPal', 'ko-KR': 'PayPal', 'ar-AE': 'PayPal' },
  'Alipay': { 'pt-BR': 'Alipay', 'ko-KR': 'Alipay', 'ar-AE': 'Alipay' },
  'WeChat Pay': { 'pt-BR': 'WeChat Pay', 'ko-KR': 'WeChat Pay', 'ar-AE': 'WeChat Pay' },
  'Apple Pay': { 'pt-BR': 'Apple Pay', 'ko-KR': 'Apple Pay', 'ar-AE': 'Apple Pay' },
  'Google Pay': { 'pt-BR': 'Google Pay', 'ko-KR': 'Google Pay', 'ar-AE': 'Google Pay' },
  'Bank Transfer': { 'pt-BR': 'Transferência bancária', 'ko-KR': '은행 송금', 'ar-AE': 'تحويل بنكي' },
  'Credit Card': { 'pt-BR': 'Cartão de crédito', 'ko-KR': '신용카드', 'ar-AE': 'بطاقة ائتمان' },
  'Debit Card': { 'pt-BR': 'Cartão de débito', 'ko-KR': '직불카드', 'ar-AE': 'بطاقة خصم' },
  
  // 常见操作
  'View': { 'pt-BR': 'Ver', 'ko-KR': '보기', 'ar-AE': 'عرض' },
  'View details': { 'pt-BR': 'Ver detalhes', 'ko-KR': '세부사항 보기', 'ar-AE': 'عرض التفاصيل' },
  'View all': { 'pt-BR': 'Ver todos', 'ko-KR': '모두 보기', 'ar-AE': 'عرض الكل' },
  'See more': { 'pt-BR': 'Ver mais', 'ko-KR': '더 보기', 'ar-AE': 'رؤية المزيد' },
  'Show': { 'pt-BR': 'Mostrar', 'ko-KR': '표시', 'ar-AE': 'إظهار' },
  'Hide': { 'pt-BR': 'Ocultar', 'ko-KR': '숨기기', 'ar-AE': 'إخفاء' },
  'Expand': { 'pt-BR': 'Expandir', 'ko-KR': '확장', 'ar-AE': 'توسيع' },
  'Collapse': { 'pt-BR': 'Recolher', 'ko-KR': '축소', 'ar-AE': 'طي' },
  'Select': { 'pt-BR': 'Selecionar', 'ko-KR': '선택', 'ar-AE': 'اختيار' },
  'Deselect': { 'pt-BR': 'Desmarcar', 'ko-KR': '선택 해제', 'ar-AE': 'إلغاء التحديد' },
  'Select all': { 'pt-BR': 'Selecionar tudo', 'ko-KR': '모두 선택', 'ar-AE': 'تحديد الكل' },
  'Clear': { 'pt-BR': 'Limpar', 'ko-KR': '지우기', 'ar-AE': 'مسح' },
  'Clear all': { 'pt-BR': 'Limpar tudo', 'ko-KR': '모두 지우기', 'ar-AE': 'مسح الكل' },
  
  // 状态
  'New': { 'pt-BR': 'Novo', 'ko-KR': '신규', 'ar-AE': 'جديد' },
  'Hot': { 'pt-BR': 'Quente', 'ko-KR': '인기', 'ar-AE': 'ساخن' },
  'Featured': { 'pt-BR': 'Destaque', 'ko-KR': '추천', 'ar-AE': 'مميز' },
  'Recommended': { 'pt-BR': 'Recomendado', 'ko-KR': '추천', 'ar-AE': 'موصى به' },
  'Popular': { 'pt-BR': 'Popular', 'ko-KR': '인기', 'ar-AE': 'شائع' },
  'Best seller': { 'pt-BR': 'Mais vendido', 'ko-KR': '베스트셀러', 'ar-AE': 'الأكثر مبيعًا' },
  'Limited': { 'pt-BR': 'Limitado', 'ko-KR': '한정', 'ar-AE': 'محدود' },
  'Exclusive': { 'pt-BR': 'Exclusivo', 'ko-KR': '독점', 'ar-AE': 'حصري' },
  
  // 数量
  'items': { 'pt-BR': 'itens', 'ko-KR': '개 항목', 'ar-AE': 'عنصر' },
  'people': { 'pt-BR': 'pessoas', 'ko-KR': '명', 'ar-AE': 'أشخاص' },
  'times': { 'pt-BR': 'vezes', 'ko-KR': '번', 'ar-AE': 'مرات' },
  'days': { 'pt-BR': 'dias', 'ko-KR': '일', 'ar-AE': 'أيام' },
  'hours': { 'pt-BR': 'horas', 'ko-KR': '시간', 'ar-AE': 'ساعات' },
  'minutes': { 'pt-BR': 'minutos', 'ko-KR': '분', 'ar-AE': 'دقائق' },
  'seconds': { 'pt-BR': 'segundos', 'ko-KR': '초', 'ar-AE': 'ثواني' },
  
  // 单位
  'kg': { 'pt-BR': 'kg', 'ko-KR': 'kg', 'ar-AE': 'كجم' },
  'g': { 'pt-BR': 'g', 'ko-KR': 'g', 'ar-AE': 'جم' },
  'm': { 'pt-BR': 'm', 'ko-KR': 'm', 'ar-AE': 'م' },
  'cm': { 'pt-BR': 'cm', 'ko-KR': 'cm', 'ar-AE': 'سم' },
  'mm': { 'pt-BR': 'mm', 'ko-KR': 'mm', 'ar-AE': 'مم' },
  'L': { 'pt-BR': 'L', 'ko-KR': 'L', 'ar-AE': 'لتر' },
  'mL': { 'pt-BR': 'mL', 'ko-KR': 'mL', 'ar-AE': 'مل' },
  
  // 货币
  'USD': { 'pt-BR': 'USD', 'ko-KR': 'USD', 'ar-AE': 'دولار أمريكي' },
  'EUR': { 'pt-BR': 'EUR', 'ko-KR': 'EUR', 'ar-AE': 'يورو' },
  'GBP': { 'pt-BR': 'GBP', 'ko-KR': 'GBP', 'ar-AE': 'جنيه إسترليني' },
  'JPY': { 'pt-BR': 'JPY', 'ko-KR': 'JPY', 'ar-AE': 'ين ياباني' },
  'KRW': { 'pt-BR': 'KRW', 'ko-KR': 'KRW', 'ar-AE': 'وون كوري' },
  'CNY': { 'pt-BR': 'CNY', 'ko-KR': 'CNY', 'ar-AE': 'يوان صيني' },
  'HKD': { 'pt-BR': 'HKD', 'ko-KR': 'HKD', 'ar-AE': 'دولار هونغ كونغ' },
  'TWD': { 'pt-BR': 'TWD', 'ko-KR': 'TWD', 'ar-AE': 'دولار تايواني' },
  
  // 业务术语
  'Box': { 'pt-BR': 'Caixa', 'ko-KR': '박스', 'ar-AE': 'صندوق' },
  'Bag': { 'pt-BR': 'Saco', 'ko-KR': '백', 'ar-AE': 'حقيبة' },
  'Pack': { 'pt-BR': 'Pacote', 'ko-KR': '팩', 'ar-AE': 'حزمة' },
  'Item': { 'pt-BR': 'Item', 'ko-KR': '아이템', 'ar-AE': 'عنصر' },
  'Product': { 'pt-BR': 'Produto', 'ko-KR': '제품', 'ar-AE': 'منتج' },
  'Goods': { 'pt-BR': 'Mercadorias', 'ko-KR': '상품', 'ar-AE': 'بضائع' },
  'Price': { 'pt-BR': 'Preço', 'ko-KR': '가격', 'ar-AE': 'سعر' },
  'Quantity': { 'pt-BR': 'Quantidade', 'ko-KR': '수량', 'ar-AE': 'كمية' },
  'Amount': { 'pt-BR': 'Valor', 'ko-KR': '금액', 'ar-AE': 'مبلغ' },
  'Total': { 'pt-BR': 'Total', 'ko-KR': '합계', 'ar-AE': 'الإجمالي' },
  'Subtotal': { 'pt-BR': 'Subtotal', 'ko-KR': '소계', 'ar-AE': 'المجموع الفرعي' },
  'Discount': { 'pt-BR': 'Desconto', 'ko-KR': '할인', 'ar-AE': 'خصم' },
  'Tax': { 'pt-BR': 'Imposto', 'ko-KR': '세금', 'ar-AE': 'ضريبة' },
  'Fee': { 'pt-BR': 'Taxa', 'ko-KR': '수수료', 'ar-AE': 'رسوم' },
  'Shipping': { 'pt-BR': 'Frete', 'ko-KR': '배송', 'ar-AE': 'شحن' },
  'Free shipping': { 'pt-BR': 'Frete grátis', 'ko-KR': '무료 배송', 'ar-AE': 'شحن مجاني' },
  
  // 用户相关
  'User': { 'pt-BR': 'Usuário', 'ko-KR': '사용자', 'ar-AE': 'مستخدم' },
  'Member': { 'pt-BR': 'Membro', 'ko-KR': '회원', 'ar-AE': 'عضو' },
  'Guest': { 'pt-BR': 'Visitante', 'ko-KR': '게스트', 'ar-AE': 'زائر' },
  'Admin': { 'pt-BR': 'Admin', 'ko-KR': '관리자', 'ar-AE': 'مشرف' },
  'Agent': { 'pt-BR': 'Agente', 'ko-KR': '에이전트', 'ar-AE': 'وكيل' },
  
  // 时间
  'Now': { 'pt-BR': 'Agora', 'ko-KR': '지금', 'ar-AE': 'الآن' },
  'Just now': { 'pt-BR': 'Agora mesmo', 'ko-KR': '방금', 'ar-AE': 'الآن' },
  'Recently': { 'pt-BR': 'Recentemente', 'ko-KR': '최근', 'ar-AE': 'مؤخرًا' },
  'Later': { 'pt-BR': 'Mais tarde', 'ko-KR': '나중에', 'ar-AE': 'لاحقًا' },
  'Soon': { 'pt-BR': 'Em breve', 'ko-KR': '곧', 'ar-AE': 'قريبًا' },
  'Expired': { 'pt-BR': 'Expirado', 'ko-KR': '만료됨', 'ar-AE': 'منتهي الصلاحية' },
  'Effective': { 'pt-BR': 'Efetivo', 'ko-KR': '유효', 'ar-AE': 'ساري المفعول' },
  
  // 其他
  'Tips': { 'pt-BR': 'Dicas', 'ko-KR': '팁', 'ar-AE': 'نصائح' },
  'Note': { 'pt-BR': 'Observação', 'ko-KR': '참고', 'ar-AE': 'ملاحظة' },
  'Warning': { 'pt-BR': 'Aviso', 'ko-KR': '경고', 'ar-AE': 'تحذير' },
  'Error': { 'pt-BR': 'Erro', 'ko-KR': '오류', 'ar-AE': 'خطأ' },
  'Success': { 'pt-BR': 'Sucesso', 'ko-KR': '성공', 'ar-AE': 'نجاح' },
  'Failed': { 'pt-BR': 'Falhou', 'ko-KR': '실패', 'ar-AE': 'فشل' },
  'Pending': { 'pt-BR': 'Pendente', 'ko-KR': '대기 중', 'ar-AE': 'معلق' },
  'Processing': { 'pt-BR': 'Processando', 'ko-KR': '처리 중', 'ar-AE': 'جاري المعالجة' },
  'Completed': { 'pt-BR': 'Concluído', 'ko-KR': '완료', 'ar-AE': 'مكتمل' },
  'Cancelled': { 'pt-BR': 'Cancelado', 'ko-KR': '취소됨', 'ar-AE': 'ملغى' },
  'Refunded': { 'pt-BR': 'Reembolsado', 'ko-KR': '환불됨', 'ar-AE': 'تم الاسترداد' },
  
  // 确认
  'Confirm': { 'pt-BR': 'Confirmar', 'ko-KR': '확인', 'ar-AE': 'تأكيد' },
  'Cancel': { 'pt-BR': 'Cancelar', 'ko-KR': '취소', 'ar-AE': 'إلغاء' },
  'Agree': { 'pt-BR': 'Concordo', 'ko-KR': '동의', 'ar-AE': 'موافقة' },
  'Disagree': { 'pt-BR': 'Discordo', 'ko-KR': '동의하지 않음', 'ar-AE': 'عدم الموافقة' },
  'Accept': { 'pt-BR': 'Aceitar', 'ko-KR': '수락', 'ar-AE': 'قبول' },
  'Reject': { 'pt-BR': 'Rejeitar', 'ko-KR': '거부', 'ar-AE': 'رفض' },
  
  // 输入
  'Enter': { 'pt-BR': 'Entrar', 'ko-KR': '입력', 'ar-AE': 'أدخل' },
  'Input': { 'pt-BR': 'Entrada', 'ko-KR': '입력', 'ar-AE': 'إدخال' },
  'Output': { 'pt-BR': 'Saída', 'ko-KR': '출력', 'ar-AE': 'إخراج' },
  'Select': { 'pt-BR': 'Selecionar', 'ko-KR': '선택', 'ar-AE': 'اختيار' },
  'Choose': { 'pt-BR': 'Escolher', 'ko-KR': '선택', 'ar-AE': 'اختر' },
  'Pick': { 'pt-BR': 'Escolher', 'ko-KR': '선택', 'ar-AE': 'اختر' },
  
  // 文件
  'File': { 'pt-BR': 'Arquivo', 'ko-KR': '파일', 'ar-AE': 'ملف' },
  'Image': { 'pt-BR': 'Imagem', 'ko-KR': '이미지', 'ar-AE': 'صورة' },
  'Video': { 'pt-BR': 'Vídeo', 'ko-KR': '비디오', 'ar-AE': 'فيديو' },
  'Audio': { 'pt-BR': 'Áudio', 'ko-KR': '오디오', 'ar-AE': 'صوت' },
  'Document': { 'pt-BR': 'Documento', 'ko-KR': '문서', 'ar-AE': 'مستند' },
  
  // 上传/下载
  'Upload': { 'pt-BR': 'Carregar', 'ko-KR': '업로드', 'ar-AE': 'رفع' },
  'Download': { 'pt-BR': 'Baixar', 'ko-KR': '다운로드', 'ar-AE': 'تنزيل' },
  'Uploading...': { 'pt-BR': 'Carregando...', 'ko-KR': '업로드 중...', 'ar-AE': 'جارٍ الرفع...' },
  'Downloading...': { 'pt-BR': 'Baixando...', 'ko-KR': '다운로드 중...', 'ar-AE': 'جارٍ التنزيل...' },
  'Upload successful': { 'pt-BR': 'Upload bem-sucedido', 'ko-KR': '업로드 성공', 'ar-AE': 'تم الرفع بنجاح' },
  'Upload failed': { 'pt-BR': 'Falha no upload', 'ko-KR': '업로드 실패', 'ar-AE': 'فشل الرفع' },
  
  // 分享
  'Share': { 'pt-BR': 'Compartilhar', 'ko-KR': '공유', 'ar-AE': 'مشاركة' },
  'Share to': { 'pt-BR': 'Compartilhar para', 'ko-KR': '공유하기', 'ar-AE': 'مشاركة إلى' },
  'Copy link': { 'pt-BR': 'Copiar link', 'ko-KR': '링크 복사', 'ar-AE': 'نسخ الرابط' },
  'Link copied': { 'pt-BR': 'Link copiado', 'ko-KR': '링크 복사됨', 'ar-AE': 'تم نسخ الرابط' },
  
  // 二维码
  'QR Code': { 'pt-BR': 'QR Code', 'ko-KR': 'QR 코드', 'ar-AE': 'رمز الاستجابة السريعة' },
  'Scan': { 'pt-BR': 'Escanear', 'ko-KR': '스캔', 'ar-AE': 'مسح' },
  'Scan QR Code': { 'pt-BR': 'Escanear QR Code', 'ko-KR': 'QR 코드 스캔', 'ar-AE': 'مسح رمز الاستجابة السريعة' },
  
  // 安全
  'Security': { 'pt-BR': 'Segurança', 'ko-KR': '보안', 'ar-AE': 'أمان' },
  'Password': { 'pt-BR': 'Senha', 'ko-KR': '비밀번호', 'ar-AE': 'كلمة المرور' },
  'Verify': { 'pt-BR': 'Verificar', 'ko-KR': '인증', 'ar-AE': 'تحقق' },
  'Verification': { 'pt-BR': 'Verificação', 'ko-KR': '인증', 'ar-AE': 'تحقق' },
  'Verified': { 'pt-BR': 'Verificado', 'ko-KR': '인증됨', 'ar-AE': 'تم التحقق' },
  'Unverified': { 'pt-BR': 'Não verificado', 'ko-KR': '인증 안 됨', 'ar-AE': 'غير محقق' },
  
  // 隐私
  'Privacy': { 'pt-BR': 'Privacidade', 'ko-KR': '개인정보', 'ar-AE': 'خصوصية' },
  'Public': { 'pt-BR': 'Público', 'ko-KR': '공개', 'ar-AE': 'عام' },
  'Private': { 'pt-BR': 'Privado', 'ko-KR': '비공개', 'ar-AE': 'خاص' },
  
  // 通知
  'Notification': { 'pt-BR': 'Notificação', 'ko-KR': '알림', 'ar-AE': 'إشعار' },
  'Push': { 'pt-BR': 'Push', 'ko-KR': '푸시', 'ar-AE': 'دفع' },
  'Email': { 'pt-BR': 'E-mail', 'ko-KR': '이메일', 'ar-AE': 'بريد إلكتروني' },
  'SMS': { 'pt-BR': 'SMS', 'ko-KR': 'SMS', 'ar-AE': 'رسالة نصية' },
  
  // 设置
  'Setting': { 'pt-BR': 'Configuração', 'ko-KR': '설정', 'ar-AE': 'إعداد' },
  'Settings': { 'pt-BR': 'Configurações', 'ko-KR': '설정', 'ar-AE': 'إعدادات' },
  'Profile': { 'pt-BR': 'Perfil', 'ko-KR': '프로필', 'ar-AE': 'الملف الشخصي' },
  'Account': { 'pt-BR': 'Conta', 'ko-KR': '계정', 'ar-AE': 'حساب' },
  
  // 其他
  'Level': { 'pt-BR': 'Nível', 'ko-KR': '레벨', 'ar-AE': 'مستوى' },
  'Rank': { 'pt-BR': 'Classificação', 'ko-KR': '순위', 'ar-AE': 'ترتيب' },
  'Score': { 'pt-BR': 'Pontuação', 'ko-KR': '점수', 'ar-AE': 'نتيجة' },
  'Point': { 'pt-BR': 'Ponto', 'ko-KR': '포인트', 'ar-AE': 'نقطة' },
  'Points': { 'pt-BR': 'Pontos', 'ko-KR': '포인트', 'ar-AE': 'نقاط' },
  'Coin': { 'pt-BR': 'Moeda', 'ko-KR': '코인', 'ar-AE': 'عملة' },
  'Coins': { 'pt-BR': 'Moedas', 'ko-KR': '코인', 'ar-AE': 'عملات' },
  'Gem': { 'pt-BR': 'Gema', 'ko-KR': '젬', 'ar-AE': 'جوهرة' },
  'Gems': { 'pt-BR': 'Gemas', 'ko-KR': '젬', 'ar-AE': 'جواهر' },
  'Diamond': { 'pt-BR': 'Diamante', 'ko-KR': '다이아몬드', 'ar-AE': 'ماسة' },
  'Diamonds': { 'pt-BR': 'Diamantes', 'ko-KR': '다이아몬드', 'ar-AE': 'ماسات' },
  
  // 活动
  'Event': { 'pt-BR': 'Evento', 'ko-KR': '이벤트', 'ar-AE': 'حدث' },
  'Activity': { 'pt-BR': 'Atividade', 'ko-KR': '활동', 'ar-AE': 'نشاط' },
  'Campaign': { 'pt-BR': 'Campanha', 'ko-KR': '캠페인', 'ar-AE': 'حملة' },
  'Promotion': { 'pt-BR': 'Promoção', 'ko-KR': '프로모션', 'ar-AE': 'ترويج' },
  'Sale': { 'pt-BR': 'Venda', 'ko-KR': '판매', 'ar-AE': 'بيع' },
  'Deal': { 'pt-BR': 'Oferta', 'ko-KR': '딜', 'ar-AE': 'صفقة' },
  'Offer': { 'pt-BR': 'Oferta', 'ko-KR': '제안', 'ar-AE': 'عرض' },
  
  // 任务/成就
  'Mission': { 'pt-BR': 'Missão', 'ko-KR': '미션', 'ar-AE': 'مهمة' },
  'Achievement': { 'pt-BR': 'Conquista', 'ko-KR': '업적', 'ar-AE': 'إنجاز' },
  'Badge': { 'pt-BR': 'Distintivo', 'ko-KR': '배지', 'ar-AE': 'شارة' },
  'Medal': { 'pt-BR': 'Medalha', 'ko-KR': '메달', 'ar-AE': 'ميدالية' },
  'Trophy': { 'pt-BR': 'Troféu', 'ko-KR': '트로피', 'ar-AE': 'كأس' },
  
  // 社交
  'Follow': { 'pt-BR': 'Seguir', 'ko-KR': '팔로우', 'ar-AE': 'متابعة' },
  'Unfollow': { 'pt-BR': 'Deixar de seguir', 'ko-KR': '언팔로우', 'ar-AE': 'إلغاء المتابعة' },
  'Following': { 'pt-BR': 'Seguindo', 'ko-KR': '팔로잉', 'ar-AE': 'متابَع' },
  'Followers': { 'pt-BR': 'Seguidores', 'ko-KR': '팔로워', 'ar-AE': 'متابعون' },
  'Like': { 'pt-BR': 'Curtir', 'ko-KR': '좋아요', 'ar-AE': 'إعجاب' },
  'Unlike': { 'pt-BR': 'Descurtir', 'ko-KR': '좋아요 취소', 'ar-AE': 'إلغاء الإعجاب' },
  'Comment': { 'pt-BR': 'Comentar', 'ko-KR': '댓글', 'ar-AE': 'تعليق' },
  'Comments': { 'pt-BR': 'Comentários', 'ko-KR': '댓글', 'ar-AE': 'تعليقات' },
  'Reply': { 'pt-BR': 'Responder', 'ko-KR': '답장', 'ar-AE': 'رد' },
  'Forward': { 'pt-BR': 'Encaminhar', 'ko-KR': '전달', 'ar-AE': 'إعادة توجيه' },
  
  // 其他
  'Search': { 'pt-BR': 'Pesquisar', 'ko-KR': '검색', 'ar-AE': 'بحث' },
  'Filter': { 'pt-BR': 'Filtrar', 'ko-KR': '필터', 'ar-AE': 'تصفية' },
  'Sort': { 'pt-BR': 'Ordenar', 'ko-KR': '정렬', 'ar-AE': 'فرز' },
  'Order by': { 'pt-BR': 'Ordenar por', 'ko-KR': '정렬 기준', 'ar-AE': 'ترتيب حسب' },
  'Ascending': { 'pt-BR': 'Crescente', 'ko-KR': '오름차순', 'ar-AE': 'تصاعدي' },
  'Descending': { 'pt-BR': 'Decrescente', 'ko-KR': '내림차순', 'ar-AE': 'تنازلي' },
  
  // 页面
  'Page': { 'pt-BR': 'Página', 'ko-KR': '페이지', 'ar-AE': 'صفحة' },
  'Previous page': { 'pt-BR': 'Página anterior', 'ko-KR': '이전 페이지', 'ar-AE': 'الصفحة السابقة' },
  'Next page': { 'pt-BR': 'Próxima página', 'ko-KR': '다음 페이지', 'ar-AE': 'الصفحة التالية' },
  'First page': { 'pt-BR': 'Primeira página', 'ko-KR': '첫 페이지', 'ar-AE': 'الصفحة الأولى' },
  'Last page': { 'pt-BR': 'Última página', 'ko-KR': '마지막 페이지', 'ar-AE': 'الصفحة الأخيرة' },
  'Go to page': { 'pt-BR': 'Ir para página', 'ko-KR': '페이지로 이동', 'ar-AE': 'الانتقال إلى صفحة' },
  
  // 表格
  'Table': { 'pt-BR': 'Tabela', 'ko-KR': '테이블', 'ar-AE': 'جدول' },
  'Row': { 'pt-BR': 'Linha', 'ko-KR': '행', 'ar-AE': 'صف' },
  'Column': { 'pt-BR': 'Coluna', 'ko-KR': '열', 'ar-AE': 'عمود' },
  'Header': { 'pt-BR': 'Cabeçalho', 'ko-KR': '헤더', 'ar-AE': 'رأس' },
  'Cell': { 'pt-BR': 'Célula', 'ko-KR': '셀', 'ar-AE': 'خلية' },
  
  // 图表
  'Chart': { 'pt-BR': 'Gráfico', 'ko-KR': '차트', 'ar-AE': 'مخطط' },
  'Graph': { 'pt-BR': 'Gráfico', 'ko-KR': '그래프', 'ar-AE': 'رسم بياني' },
  'Report': { 'pt-BR': 'Relatório', 'ko-KR': '보고서', 'ar-AE': 'تقرير' },
  'Statistics': { 'pt-BR': 'Estatísticas', 'ko-KR': '통계', 'ar-AE': 'إحصائيات' },
  'Analytics': { 'pt-BR': 'Análises', 'ko-KR': '분석', 'ar-AE': 'تحليلات' },
  
  // 数据
  'Data': { 'pt-BR': 'Dados', 'ko-KR': '데이터', 'ar-AE': 'بيانات' },
  'Database': { 'pt-BR': 'Banco de dados', 'ko-KR': '데이터베이스', 'ar-AE': 'قاعدة بيانات' },
  'Record': { 'pt-BR': 'Registro', 'ko-KR': '기록', 'ar-AE': 'سجل' },
  'Records': { 'pt-BR': 'Registros', 'ko-KR': '기록', 'ar-AE': 'سجلات' },
  'History': { 'pt-BR': 'Histórico', 'ko-KR': '기록', 'ar-AE': 'تاريخ' },
  'Log': { 'pt-BR': 'Log', 'ko-KR': '로그', 'ar-AE': 'سجل' },
  'Logs': { 'pt-BR': 'Logs', 'ko-KR': '로그', 'ar-AE': 'سجلات' },
  
  // 系统
  'System': { 'pt-BR': 'Sistema', 'ko-KR': '시스템', 'ar-AE': 'نظام' },
  'Server': { 'pt-BR': 'Servidor', 'ko-KR': '서버', 'ar-AE': 'خادم' },
  'Client': { 'pt-BR': 'Cliente', 'ko-KR': '클라이언트', 'ar-AE': 'عميل' },
  'Network': { 'pt-BR': 'Rede', 'ko-KR': '네트워크', 'ar-AE': 'شبكة' },
  'Connection': { 'pt-BR': 'Conexão', 'ko-KR': '연결', 'ar-AE': 'اتصال' },
  'Connected': { 'pt-BR': 'Conectado', 'ko-KR': '연결됨', 'ar-AE': 'متصل' },
  'Disconnected': { 'pt-BR': 'Desconectado', 'ko-KR': '연결 끊김', 'ar-AE': 'غير متصل' },
  'Online': { 'pt-BR': 'Online', 'ko-KR': '온라인', 'ar-AE': 'متصل' },
  'Offline': { 'pt-BR': 'Offline', 'ko-KR': '오프라인', 'ar-AE': 'غير متصل' },
  
  // 同步
  'Sync': { 'pt-BR': 'Sincronizar', 'ko-KR': '동기화', 'ar-AE': 'مزامنة' },
  'Syncing...': { 'pt-BR': 'Sincronizando...', 'ko-KR': '동기화 중...', 'ar-AE': 'جارٍ المزامنة...' },
  'Synced': { 'pt-BR': 'Sincronizado', 'ko-KR': '동기화됨', 'ar-AE': 'تمت المزامنة' },
  
  // 备份
  'Backup': { 'pt-BR': 'Backup', 'ko-KR': '백업', 'ar-AE': 'نسخة احتياطية' },
  'Restore': { 'pt-BR': 'Restaurar', 'ko-KR': '복원', 'ar-AE': 'استعادة' },
  'Import': { 'pt-BR': 'Importar', 'ko-KR': '가져오기', 'ar-AE': 'استيراد' },
  'Export': { 'pt-BR': 'Exportar', 'ko-KR': '내보내기', 'ar-AE': 'تصدير' },
  
  // 清理
  'Clean': { 'pt-BR': 'Limpar', 'ko-KR': '정리', 'ar-AE': 'تنظيف' },
  'Clear': { 'pt-BR': 'Limpar', 'ko-KR': '지우기', 'ar-AE': 'مسح' },
  'Purge': { 'pt-BR': 'Purgar', 'ko-KR': '제거', 'ar-AE': 'تطهير' },
  'Delete': { 'pt-BR': 'Excluir', 'ko-KR': '삭제', 'ar-AE': 'حذف' },
  'Remove': { 'pt-BR': 'Remover', 'ko-KR': '제거', 'ar-AE': 'إزالة' },
  
  // 编辑
  'Edit': { 'pt-BR': 'Editar', 'ko-KR': '편집', 'ar-AE': 'تعديل' },
  'Create': { 'pt-BR': 'Criar', 'ko-KR': '생성', 'ar-AE': 'إنشاء' },
  'Update': { 'pt-BR': 'Atualizar', 'ko-KR': '업데이트', 'ar-AE': 'تحديث' },
  'Modify': { 'pt-BR': 'Modificar', 'ko-KR': '수정', 'ar-AE': 'تعديل' },
  'Change': { 'pt-BR': 'Alterar', 'ko-KR': '변경', 'ar-AE': 'تغيير' },
  
  // 保存
  'Save': { 'pt-BR': 'Salvar', 'ko-KR': '저장', 'ar-AE': 'حفظ' },
  'Saved': { 'pt-BR': 'Salvo', 'ko-KR': '저장됨', 'ar-AE': 'محفوظ' },
  'Saving...': { 'pt-BR': 'Salvando...', 'ko-KR': '저장 중...', 'ar-AE': 'جارٍ الحفظ...' },
  'Auto save': { 'pt-BR': 'Salvar automaticamente', 'ko-KR': '자동 저장', 'ar-AE': 'حفظ تلقائي' },
  
  // 加载
  'Load': { 'pt-BR': 'Carregar', 'ko-KR': '불러오기', 'ar-AE': 'تحميل' },
  'Loading...': { 'pt-BR': 'Carregando...', 'ko-KR': '로딩 중...', 'ar-AE': 'جاري التحميل...' },
  'Loaded': { 'pt-BR': 'Carregado', 'ko-KR': '로드됨', 'ar-AE': 'محمّل' },
  'Reload': { 'pt-BR': 'Recarregar', 'ko-KR': '다시 불러오기', 'ar-AE': 'إعادة تحميل' },
  
  // 刷新
  'Refresh': { 'pt-BR': 'Atualizar', 'ko-KR': '새로고침', 'ar-AE': 'تحديث' },
  'Refreshing...': { 'pt-BR': 'Atualizando...', 'ko-KR': '새로고침 중...', 'ar-AE': 'جاري التحديث...' },
  'Refreshed': { 'pt-BR': 'Atualizado', 'ko-KR': '새로고침됨', 'ar-AE': 'محدث' },
  
  // 重试
  'Retry': { 'pt-BR': 'Tentar novamente', 'ko-KR': '다시 시도', 'ar-AE': 'إعادة المحاولة' },
  'Retrying...': { 'pt-BR': 'Tentando novamente...', 'ko-KR': '다시 시도 중...', 'ar-AE': 'جاري إعادة المحاولة...' },
  
  // 超时
  'Timeout': { 'pt-BR': 'Tempo esgotado', 'ko-KR': '시간 초과', 'ar-AE': 'انتهت المهلة' },
  'Timed out': { 'pt-BR': 'Tempo esgotado', 'ko-KR': '시간 초과됨', 'ar-AE': 'انتهت المهلة' },
  
  // 连接
  'Connecting...': { 'pt-BR': 'Conectando...', 'ko-KR': '연결 중...', 'ar-AE': 'جاري الاتصال...' },
  'Connection failed': { 'pt-BR': 'Falha na conexão', 'ko-KR': '연결 실패', 'ar-AE': 'فشل الاتصال' },
  'Connection timeout': { 'pt-BR': 'Tempo limite de conexão', 'ko-KR': '연결 시간 초과', 'ar-AE': 'مهلة الاتصال' },
  
  // 错误
  'Something went wrong': { 'pt-BR': 'Algo deu errado', 'ko-KR': '문제가 발생했습니다', 'ar-AE': 'حدث خطأ ما' },
  'Please try again': { 'pt-BR': 'Por favor, tente novamente', 'ko-KR': '다시 시도해 주세요', 'ar-AE': 'يرجى المحاولة مرة أخرى' },
  'Contact support': { 'pt-BR': 'Contatar suporte', 'ko-KR': '지원팀에 문의', 'ar-AE': 'الاتصال بالدعم' },
  
  // 成功
  'Congratulations!': { 'pt-BR': 'Parabéns!', 'ko-KR': '축하합니다!', 'ar-AE': 'تهانينا!' },
  'Well done!': { 'pt-BR': 'Muito bem!', 'ko-KR': '잘했습니다!', 'ar-AE': 'أحسنت!' },
  'Great!': { 'pt-BR': 'Ótimo!', 'ko-KR': '훌륭합니다!', 'ar-AE': 'رائع!' },
  
  // 提示
  'Good luck!': { 'pt-BR': 'Boa sorte!', 'ko-KR': '행운을 빕니다!', 'ar-AE': 'حظًا سعيدًا!' },
  'Thank you!': { 'pt-BR': 'Obrigado!', 'ko-KR': '감사합니다!', 'ar-AE': 'شكرًا!' },
  'Welcome!': { 'pt-BR': 'Bem-vindo!', 'ko-KR': '환영합니다!', 'ar-AE': 'مرحبًا!' },
  
  // 其他
  'Tips': { 'pt-BR': 'Dicas', 'ko-KR': '팁', 'ar-AE': 'نصائح' },
  'Notice': { 'pt-BR': 'Aviso', 'ko-KR': '공지', 'ar-AE': 'إشعار' },
  'Announcement': { 'pt-BR': 'Anúncio', 'ko-KR': '공지', 'ar-AE': 'إعلان' },
  'Bulletin': { 'pt-BR': 'Boletim', 'ko-KR': '게시판', 'ar-AE': 'نشرة' },
};

// 合并词典
const ALL_TRANSLATIONS = { ...MAIN_DICT, ...SUPPLEMENT1, ...SUPPLEMENT2 };

function loadLocale(locale) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveLocale(locale, data) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
}

function flatten(obj, prefix = '') {
  const result = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      Object.assign(result, flatten(v, key));
    } else {
      result[key] = v;
    }
  }
  return result;
}

function unflatten(flat) {
  const result = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.');
    let current = result;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (current[part] === undefined) current[part] = {};
      current = current[part];
    }
    current[parts[parts.length - 1]] = value;
  }
  return result;
}

const enData = loadLocale('en-US');
const enFlat = flatten(enData);

const targetLocales = ['pt-BR', 'ko-KR', 'ar-AE'];
const stats = {};

for (const locale of targetLocales) {
  const localeData = loadLocale(locale);
  const localeFlat = flatten(localeData);
  
  let translated = 0;
  let notFound = 0;
  const notFoundList = [];
  
  for (const [key, enValue] of Object.entries(enFlat)) {
    if (typeof enValue !== 'string') continue;
    const localeValue = localeFlat[key];
    
    // 只处理与英文相同的条目
    if (typeof localeValue === 'string' && localeValue === enValue) {
      const translation = ALL_TRANSLATIONS[enValue];
      if (translation && translation[locale]) {
        localeFlat[key] = translation[locale];
        translated++;
      } else {
        notFound++;
        notFoundList.push({ key, value: enValue });
      }
    }
  }
  
  // 保存
  const newData = unflatten(localeFlat);
  saveLocale(locale, newData);
  
  stats[locale] = { translated, notFound };
  console.log(`${locale}: 翻译 ${translated} 条, 未找到 ${notFound} 条`);
  
  if (notFoundList.length > 0) {
    console.log(`  前10条未找到:`);
    notFoundList.slice(0, 10).forEach(item => console.log(`    ${item.key}: ${item.value.substring(0, 60)}`));
  }
}

// 保存统计
const statsPath = path.join(EVIDENCE_DIR, 'r15-p1-05-supplement2-stats.json');
fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
console.log(`\n统计保存: ${statsPath}`);

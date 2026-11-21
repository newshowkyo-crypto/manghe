#!/usr/bin/env node
/**
 * R11 E01: 完整清理扩展 locale 英文残留
 * 处理所有明确英文短语，保留品牌名/占位符/合理同文
 */
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../src/locales');
const FILES = ['pt-BR.json', 'ko-KR.json', 'ar-AE.json'];

// 明确英文短语 → 各语言翻译
const MAPS = {
  'pt-BR': {
    // 导航与通用
    'No data': 'Nenhum dado', 'Network error, please try again later': 'Erro de rede, tente novamente mais tarde',
    'Copied': 'Copiado', 'Copy failed': 'Falha ao copiar', 'Please sign in first': 'Faça login primeiro',
    'Operation successful': 'Operação bem-sucedida', 'Operation failed': 'Falha na operação',
    'Got it': 'Entendi', 'I understand': 'Eu entendo', 'Feature not available yet': 'Recurso ainda não disponível',
    'Too many operations. Please try again later.': 'Muitas operações. Tente novamente mais tarde.',
    'Load More': 'Carregar mais', 'New version v{version} available': 'Nova versão v{version} disponível',
    'A new version is available, please update now': 'Uma nova versão está disponível, atualize agora',
    'Update now': 'Atualizar agora', 'Later': 'Mais tarde', 'Update complete': 'Atualização concluída',
    'The app will restart to apply the update': 'O aplicativo será reiniciado para aplicar a atualização',
    'Installation failed, please retry': 'Falha na instalação, tente novamente',
    'Download failed, status code: {code}': 'Falha no download, código de status: {code}',
    'Download failed, please check the network': 'Falha no download, verifique a rede',
    'Downloading {progress}%': 'Baixando {progress}%', 'Payment result': 'Resultado do pagamento',
    'Category': 'Categoria', 'Product detail': 'Detalhes do produto', 'Confirm order': 'Confirmar pedido',
    'Payment successful': 'Pagamento bem-sucedido', 'Create room': 'Criar sala', 'Choose gift': 'Escolher presente',
    'Room detail': 'Detalhes da sala', 'Terms of Service': 'Termos de Serviço', 'Privacy center': 'Central de privacidade',
    'Addresses': 'Endereços', 'New address': 'Novo endereço', 'Settings': 'Configurações',
    'Gift code': 'Código de presente', 'Coupons': 'Cupons', 'My orders': 'Meus pedidos', 'After-sales': 'Pós-venda',
    // 导航菜单
    'Home': 'Início', 'Blind Box': 'Caixa Surpresa', 'Mall': 'Loja', 'My': 'Eu', 'Warehouse': 'Armazém',
    'Recharge': 'Recarregar', 'Withdraw': 'Sacar', 'Sign In': 'Check-in', 'Invite': 'Convidar', 'Ranking': 'Classificação',
    'Yfs': 'Yfs', 'Ddp': 'Ddp', 'Lord': 'Lord', 'Lucky Bag': 'Saco da Sorte', 'Ring': 'Anel', 'Pt': 'Pt',
    'Welfare Pool': 'Pool de Benefícios', 'Week Limit': 'Limite Semanal', 'Daily Benefits': 'Benefícios Diários',
    // 业务字段
    'Balance': 'Saldo', 'Integral': 'Pontos', 'Commission': 'Comissão', 'Freeze': 'Congelado',
    'Total': 'Total', 'Subtotal': 'Subtotal', 'Discount': 'Desconto', 'Shipping': 'Frete',
    'Status': 'Status', 'Pending': 'Pendente', 'Completed': 'Concluído', 'Cancelled': 'Cancelado',
    'Refunded': 'Reembolsado', 'Failed': 'Falhou', 'Success': 'Sucesso', 'Processing': 'Processando',
    'Waiting': 'Aguardando', 'Rejected': 'Rejeitado', 'Approved': 'Aprovado',
    // 操作
    'Submit': 'Enviar', 'Cancel': 'Cancelar', 'Confirm': 'Confirmar', 'Save': 'Salvar', 'Delete': 'Excluir',
    'Edit': 'Editar', 'Add': 'Adicionar', 'Remove': 'Remover', 'Search': 'Buscar', 'Filter': 'Filtrar',
    'Reset': 'Redefinir', 'Refresh': 'Atualizar', 'Back': 'Voltar', 'Next': 'Próximo', 'Previous': 'Anterior',
    'View': 'Ver', 'Details': 'Detalhes', 'More': 'Mais', 'All': 'Todos', 'None': 'Nenhum',
    // 表单
    'Required': 'Obrigatório', 'Optional': 'Opcional', 'Invalid': 'Inválido', 'Valid': 'Válido',
    'Name': 'Nome', 'Phone': 'Telefone', 'Email': 'E-mail', 'Address': 'Endereço', 'Password': 'Senha',
    'Code': 'Código', 'Amount': 'Valor', 'Quantity': 'Quantidade', 'Price': 'Preço', 'Time': 'Hora',
    'Date': 'Data', 'Type': 'Tipo', 'Remark': 'Observação', 'Reason': 'Motivo', 'Description': 'Descrição',
    // 消息
    'Success!': 'Sucesso!', 'Failed!': 'Falhou!', 'Error': 'Erro', 'Warning': 'Aviso', 'Info': 'Informação',
    'Loading...': 'Carregando...', 'Please wait...': 'Por favor, aguarde...', 'No more data': 'Não há mais dados',
    'Pull to refresh': 'Puxe para atualizar', 'Release to refresh': 'Solte para atualizar',
    'Are you sure?': 'Tem certeza?', 'Confirm deletion?': 'Confirmar exclusão?',
    'Please enter': 'Por favor, insira', 'Please select': 'Por favor, selecione',
    'Minimum': 'Mínimo', 'Maximum': 'Máximo', 'Limit': 'Limite',
    // 账户
    'Profile': 'Perfil', 'Account': 'Conta', 'Security': 'Segurança', 'Notification': 'Notificação',
    'Language': 'Idioma', 'Theme': 'Tema', 'Help': 'Ajuda', 'About': 'Sobre', 'Logout': 'Sair',
    'Login': 'Entrar', 'Register': 'Registrar', 'Forgot password?': 'Esqueceu a senha?',
    'Remember me': 'Lembrar de mim', 'Agree to': 'Concordar com', 'Privacy Policy': 'Política de Privacidade',
    // 订单
    'Order': 'Pedido', 'Order No': 'Nº do Pedido', 'Order Time': 'Hora do Pedido', 'Order Status': 'Status do Pedido',
    'Payment Method': 'Método de Pagamento', 'Payment Time': 'Hora do Pagamento', 'Payment Status': 'Status do Pagamento',
    'Ship To': 'Enviar Para', 'Receiver': 'Destinatário', 'Tracking No': 'Nº de Rastreamento',
    'Shipped': 'Enviado', 'Received': 'Recebido', 'Delivering': 'Em Entrega', 'Pending Payment': 'Pagamento Pendente',
    // 其他
    'Hot': 'Quente', 'New': 'Novo', 'Sale': 'Promoção', 'Recommend': 'Recomendado', 'Popular': 'Popular',
    'Free': 'Grátis', 'Paid': 'Pago', 'Vip': 'VIP', 'Member': 'Membro', 'User': 'Usuário',
    'Customer Service': 'Atendimento ao Cliente', 'Feedback': 'Feedback', 'Report': 'Relatório',
    'Version': 'Versão', 'Update': 'Atualização', 'Download': 'Download', 'Upload': 'Upload',
    'Share': 'Compartilhar', 'Like': 'Curtir', 'Follow': 'Seguir', 'Followed': 'Seguindo',
  },
  'ko-KR': {
    // 导航与通用
    'No data': '데이터 없음', 'Network error, please try again later': '네트워크 오류, 나중에 다시 시도하세요',
    'Copied': '복사됨', 'Copy failed': '복사 실패', 'Please sign in first': '먼저 로그인하세요',
    'Operation successful': '작업 성공', 'Operation failed': '작업 실패', 'Got it': '확인', 'I understand': '이해했습니다',
    'Feature not available yet': '아직 사용할 수 없는 기능입니다', 'Too many operations. Please try again later.': '작업이 너무 많습니다. 나중에 다시 시도하세요.',
    'Load More': '더 보기', 'New version v{version} available': '새 버전 v{version} 사용 가능',
    'A new version is available, please update now': '새 버전이 있습니다. 지금 업데이트하세요',
    'Update now': '지금 업데이트', 'Later': '나중에', 'Update complete': '업데이트 완료',
    'The app will restart to apply the update': '업데이트를 적용하기 위해 앱이 다시 시작됩니다',
    'Installation failed, please retry': '설치 실패, 다시 시도하세요',
    'Download failed, status code: {code}': '다운로드 실패, 상태 코드: {code}',
    'Download failed, please check the network': '다운로드 실패, 네트워크를 확인하세요',
    'Downloading {progress}%': '{progress}% 다운로드 중', 'Payment result': '결제 결과',
    'Category': '카테고리', 'Product detail': '상품 상세', 'Confirm order': '주문 확인',
    'Payment successful': '결제 성공', 'Create room': '방 만들기', 'Choose gift': '선물 선택',
    'Room detail': '방 상세', 'Terms of Service': '서비스 약관', 'Privacy center': '개인정보 센터',
    'Addresses': '주소', 'New address': '새 주소', 'Settings': '설정',
    'Gift code': '기프트 코드', 'Coupons': '쿠폰', 'My orders': '내 주문', 'After-sales': '사후 서비스',
    // 导航菜单
    'Home': '홈', 'Blind Box': '블라인드 박스', 'Mall': '몰', 'My': '마이', 'Warehouse': '창고',
    'Recharge': '충전', 'Withdraw': '출금', 'Sign In': '출석', 'Invite': '초대', 'Ranking': '순위',
    'Yfs': 'Yfs', 'Ddp': 'Ddp', 'Lord': 'Lord', 'Lucky Bag': '럭키백', 'Ring': '반지', 'Pt': 'Pt',
    'Welfare Pool': '복지 풀', 'Week Limit': '주간 한도', 'Daily Benefits': '일일 혜택',
    // 业务字段
    'Balance': '잔액', 'Integral': '포인트', 'Commission': '수수료', 'Freeze': '동결',
    'Total': '합계', 'Subtotal': '소계', 'Discount': '할인', 'Shipping': '배송비',
    'Status': '상태', 'Pending': '대기 중', 'Completed': '완료', 'Cancelled': '취소됨',
    'Refunded': '환불됨', 'Failed': '실패', 'Success': '성공', 'Processing': '처리 중',
    'Waiting': '대기 중', 'Rejected': '거부됨', 'Approved': '승인됨',
    // 操作
    'Submit': '제출', 'Cancel': '취소', 'Confirm': '확인', 'Save': '저장', 'Delete': '삭제',
    'Edit': '편집', 'Add': '추가', 'Remove': '제거', 'Search': '검색', 'Filter': '필터',
    'Reset': '재설정', 'Refresh': '새로 고침', 'Back': '뒤로', 'Next': '다음', 'Previous': '이전',
    'View': '보기', 'Details': '세부 정보', 'More': '더보기', 'All': '전체', 'None': '없음',
    // 表单
    'Required': '필수', 'Optional': '선택', 'Invalid': '유효하지 않음', 'Valid': '유효함',
    'Name': '이름', 'Phone': '전화', 'Email': '이메일', 'Address': '주소', 'Password': '비밀번호',
    'Code': '코드', 'Amount': '금액', 'Quantity': '수량', 'Price': '가격', 'Time': '시간',
    'Date': '날짜', 'Type': '유형', 'Remark': '비고', 'Reason': '사유', 'Description': '설명',
    // 消息
    'Success!': '성공!', 'Failed!': '실패!', 'Error': '오류', 'Warning': '경고', 'Info': '정보',
    'Loading...': '로딩 중...', 'Please wait...': '잠시 기다려 주세요...', 'No more data': '더 이상 데이터 없음',
    'Pull to refresh': '당겨서 새로 고침', 'Release to refresh': '놓아서 새로 고침',
    'Are you sure?': '확실합니까?', 'Confirm deletion?': '삭제를 확인합니까?',
    'Please enter': '입력하세요', 'Please select': '선택하세요',
    'Minimum': '최소', 'Maximum': '최대', 'Limit': '한도',
    // 账户
    'Profile': '프로필', 'Account': '계정', 'Security': '보안', 'Notification': '알림',
    'Language': '언어', 'Theme': '테마', 'Help': '도움말', 'About': '정보', 'Logout': '로그아웃',
    'Login': '로그인', 'Register': '회원가입', 'Forgot password?': '비밀번호를 잊으셨습니까?',
    'Remember me': '로그인 상태 유지', 'Agree to': '동의', 'Privacy Policy': '개인정보 처리방침',
    // 订单
    'Order': '주문', 'Order No': '주문 번호', 'Order Time': '주문 시간', 'Order Status': '주문 상태',
    'Payment Method': '결제 방법', 'Payment Time': '결제 시간', 'Payment Status': '결제 상태',
    'Ship To': '배송지', 'Receiver': '수령인', 'Tracking No': '추적 번호',
    'Shipped': '배송됨', 'Received': '수령됨', 'Delivering': '배송 중', 'Pending Payment': '결제 대기',
    // 其他
    'Hot': '인기', 'New': '신규', 'Sale': '할인', 'Recommend': '추천', 'Popular': '인기',
    'Free': '무료', 'Paid': '유료', 'Vip': 'VIP', 'Member': '회원', 'User': '사용자',
    'Customer Service': '고객 서비스', 'Feedback': '피드백', 'Report': '보고서',
    'Version': '버전', 'Update': '업데이트', 'Download': '다운로드', 'Upload': '업로드',
    'Share': '공유', 'Like': '좋아요', 'Follow': '팔로우', 'Followed': '팔로잉',
  },
  'ar-AE': {
    // 导航与通用
    'No data': 'لا توجد بيانات', 'Network error, please try again later': 'خطأ في الشبكة، يرجى المحاولة مرة أخرى لاحقًا',
    'Copied': 'تم النسخ', 'Copy failed': 'فشل النسخ', 'Please sign in first': 'يرجى تسجيل الدخول أولاً',
    'Operation successful': 'نجحت العملية', 'Operation failed': 'فشلت العملية', 'Got it': 'فهمت', 'I understand': 'أنا أفهم',
    'Feature not available yet': 'الميزة غير متوفرة بعد', 'Too many operations. Please try again later.': 'عمليات كثيرة جدًا. يرجى المحاولة مرة أخرى لاحقًا.',
    'Load More': 'تحميل المزيد', 'New version v{version} available': 'الإصدار الجديد v{version} متاح',
    'A new version is available, please update now': 'يتوفر إصدار جديد، يرجى التحديث الآن',
    'Update now': 'التحديث الآن', 'Later': 'لاحقًا', 'Update complete': 'اكتمل التحديث',
    'The app will restart to apply the update': 'سيتم إعادة تشغيل التطبيق لتطبيق التحديث',
    'Installation failed, please retry': 'فشل التثبيت، يرجى المحاولة مرة أخرى',
    'Download failed, status code: {code}': 'فشل التنزيل، رمز الحالة: {code}',
    'Download failed, please check the network': 'فشل التنزيل، يرجى التحقق من الشبكة',
    'Downloading {progress}%': 'جارٍ التنزيل {progress}%', 'Payment result': 'نتيجة الدفع',
    'Category': 'الفئة', 'Product detail': 'تفاصيل المنتج', 'Confirm order': 'تأكيد الطلب',
    'Payment successful': 'تم الدفع بنجاح', 'Create room': 'إنشاء غرفة', 'Choose gift': 'اختر الهدية',
    'Room detail': 'تفاصيل الغرفة', 'Terms of Service': 'شروط الخدمة', 'Privacy center': 'مركز الخصوصية',
    'Addresses': 'العناوين', 'New address': 'عنوان جديد', 'Settings': 'الإعدادات',
    'Gift code': 'رمز الهدية', 'Coupons': 'القسائم', 'My orders': 'طلباتي', 'After-sales': 'خدمة ما بعد البيع',
    // 导航菜单
    'Home': 'الرئيسية', 'Blind Box': 'صندوق المفاجآت', 'Mall': 'المتجر', 'My': 'حسابي', 'Warehouse': 'المستودع',
    'Recharge': 'شحن', 'Withdraw': 'سحب', 'Sign In': 'تسجيل الدخول', 'Invite': 'دعوة', 'Ranking': 'الترتيب',
    'Yfs': 'Yfs', 'Ddp': 'Ddp', 'Lord': 'Lord', 'Lucky Bag': 'حقيبة الحظ', 'Ring': 'خاتم', 'Pt': 'Pt',
    'Welfare Pool': 'مجمع الرفاهية', 'Week Limit': 'الحد الأسبوعي', 'Daily Benefits': 'الفوائد اليومية',
    // 业务字段
    'Balance': 'الرصيد', 'Integral': 'النقاط', 'Commission': 'العمولة', 'Freeze': 'المجمد',
    'Total': 'المجموع', 'Subtotal': 'المجموع الفرعي', 'Discount': 'الخصم', 'Shipping': 'الشحن',
    'Status': 'الحالة', 'Pending': 'قيد الانتظار', 'Completed': 'مكتمل', 'Cancelled': 'ملغى',
    'Refunded': 'مسترد', 'Failed': 'فشل', 'Success': 'نجاح', 'Processing': 'قيد المعالجة',
    'Waiting': 'قيد الانتظار', 'Rejected': 'مرفوض', 'Approved': 'موافق عليه',
    // 操作
    'Submit': 'إرسال', 'Cancel': 'إلغاء', 'Confirm': 'تأكيد', 'Save': 'حفظ', 'Delete': 'حذف',
    'Edit': 'تعديل', 'Add': 'إضافة', 'Remove': 'إزالة', 'Search': 'بحث', 'Filter': 'تصفية',
    'Reset': 'إعادة تعيين', 'Refresh': 'تحديث', 'Back': 'رجوع', 'Next': 'التالي', 'Previous': 'السابق',
    'View': 'عرض', 'Details': 'التفاصيل', 'More': 'المزيد', 'All': 'الكل', 'None': 'لا شيء',
    // 表单
    'Required': 'مطلوب', 'Optional': 'اختياري', 'Invalid': 'غير صالح', 'Valid': 'صالح',
    'Name': 'الاسم', 'Phone': 'الهاتف', 'Email': 'البريد الإلكتروني', 'Address': 'العنوان', 'Password': 'كلمة المرور',
    'Code': 'الرمز', 'Amount': 'المبلغ', 'Quantity': 'الكمية', 'Price': 'السعر', 'Time': 'الوقت',
    'Date': 'التاريخ', 'Type': 'النوع', 'Remark': 'ملاحظة', 'Reason': 'السبب', 'Description': 'الوصف',
    // 消息
    'Success!': 'نجاح!', 'Failed!': 'فشل!', 'Error': 'خطأ', 'Warning': 'تحذير', 'Info': 'معلومات',
    'Loading...': 'جارٍ التحميل...', 'Please wait...': 'يرجى الانتظار...', 'No more data': 'لا توجد بيانات أخرى',
    'Pull to refresh': 'اسحب للتحديث', 'Release to refresh': 'حرر للتحديث',
    'Are you sure?': 'هل أنت متأكد؟', 'Confirm deletion?': 'تأكيد الحذف؟',
    'Please enter': 'يرجى الإدخال', 'Please select': 'يرجى الاختيار',
    'Minimum': 'الحد الأدنى', 'Maximum': 'الحد الأقصى', 'Limit': 'الحد',
    // 账户
    'Profile': 'الملف الشخصي', 'Account': 'الحساب', 'Security': 'الأمان', 'Notification': 'الإشعارات',
    'Language': 'اللغة', 'Theme': 'السمة', 'Help': 'المساعدة', 'About': 'حول', 'Logout': 'تسجيل الخروج',
    'Login': 'تسجيل الدخول', 'Register': 'التسجيل', 'Forgot password?': 'هل نسيت كلمة المرور؟',
    'Remember me': 'تذكرني', 'Agree to': 'أوافق على', 'Privacy Policy': 'سياسة الخصوصية',
    // 订单
    'Order': 'الطلب', 'Order No': 'رقم الطلب', 'Order Time': 'وقت الطلب', 'Order Status': 'حالة الطلب',
    'Payment Method': 'طريقة الدفع', 'Payment Time': 'وقت الدفع', 'Payment Status': 'حالة الدفع',
    'Ship To': 'الشحن إلى', 'Receiver': 'المستلم', 'Tracking No': 'رقم التتبع',
    'Shipped': 'تم الشحن', 'Received': 'تم الاستلام', 'Delivering': 'قيد التسليم', 'Pending Payment': 'في انتظار الدفع',
    // 其他
    'Hot': 'ساخن', 'New': 'جديد', 'Sale': 'تخفيض', 'Recommend': 'موصى به', 'Popular': 'شائع',
    'Free': 'مجاني', 'Paid': 'مدفوع', 'Vip': 'VIP', 'Member': 'عضو', 'User': 'مستخدم',
    'Customer Service': 'خدمة العملاء', 'Feedback': 'ملاحظات', 'Report': 'تقرير',
    'Version': 'الإصدار', 'Update': 'تحديث', 'Download': 'تنزيل', 'Upload': 'رفع',
    'Share': 'مشاركة', 'Like': 'إعجاب', 'Follow': 'متابعة', 'Followed': 'متابَع',
  },
};

function walk(obj, dict) {
  if (!obj || typeof obj !== 'object') return 0;
  if (!dict || typeof dict !== 'object') return 0;
  let replaced = 0;
  for (const k of Object.keys(obj)) {
    const val = obj[k];
    if (typeof val === 'string') {
      if (Object.prototype.hasOwnProperty.call(dict, val)) {
        obj[k] = dict[val];
        replaced++;
      }
    } else if (val && typeof val === 'object') {
      replaced += walk(val, dict);
    }
  }
  return replaced;
}

for (const f of FILES) {
  const p = path.join(LOCALES_DIR, f);
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  const localeKey = f.replace(/\.json$/, '');
  const dict = MAPS[localeKey];
  const replaced = walk(j, dict);
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  console.log(`${f}: replaced=${replaced}`);
}

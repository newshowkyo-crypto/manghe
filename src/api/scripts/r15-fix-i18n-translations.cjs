#!/usr/bin/env node
/**
 * R15-P1-05: 批量翻译英文同文候选
 *
 * 使用预定义翻译词典，对 pt-BR/ko-KR/ar-AE 三语进行批量翻译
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

// 加载扩展翻译词典
const TRANSLATIONS = require('./r15-i18n-dictionary.cjs');

// 合并原有词典
const EXTRA_TRANSLATIONS = {
  // 通用术语
  'Payment cancelled': { 'pt-BR': 'Pagamento cancelado', 'ko-KR': '결제 취소됨', 'ar-AE': 'تم إلغاء الدفع' },
  'Payment incomplete': { 'pt-BR': 'Pagamento incompleto', 'ko-KR': '결제 미완료', 'ar-AE': 'الدفع غير مكتمل' },
  'Payment processing': { 'pt-BR': 'Pagamento em processamento', 'ko-KR': '결제 처리 중', 'ar-AE': 'جاري معالجة الدفع' },
  'Confirming...': { 'pt-BR': 'Confirmando...', 'ko-KR': '확인 중...', 'ar-AE': 'جاري التأكيد...' },
  'Payment successful': { 'pt-BR': 'Pagamento bem-sucedido', 'ko-KR': '결제 성공', 'ar-AE': 'تم الدفع بنجاح' },
  'Payment failed': { 'pt-BR': 'Falha no pagamento', 'ko-KR': '결제 실패', 'ar-AE': 'فشل الدفع' },
  'Order pending': { 'pt-BR': 'Pedido pendente', 'ko-KR': '주문 대기 중', 'ar-AE': 'الطلب معلق' },
  'Order completed': { 'pt-BR': 'Pedido concluído', 'ko-KR': '주문 완료', 'ar-AE': 'تم إكمال الطلب' },
  'Order cancelled': { 'pt-BR': 'Pedido cancelado', 'ko-KR': '주문 취소', 'ar-AE': 'تم إلغاء الطلب' },
  'Insufficient balance': { 'pt-BR': 'Saldo insuficiente', 'ko-KR': '잔액 부족', 'ar-AE': 'الرصيد غير كافٍ' },
  'Invalid credentials': { 'pt-BR': 'Credenciais inválidas', 'ko-KR': '잘못된 자격 증명', 'ar-AE': 'بيانات اعتماد غير صالحة' },
  'Network error': { 'pt-BR': 'Erro de rede', 'ko-KR': '네트워크 오류', 'ar-AE': 'خطأ في الشبكة' },
  'Server error': { 'pt-BR': 'Erro do servidor', 'ko-KR': '서버 오류', 'ar-AE': 'خطأ في الخادم' },
  'Session expired': { 'pt-BR': 'Sessão expirada', 'ko-KR': '세션 만료', 'ar-AE': 'انتهت الجلسة' },
  'Please login': { 'pt-BR': 'Por favor, faça login', 'ko-KR': '로그인 해주세요', 'ar-AE': 'يرجى تسجيل الدخول' },
  'Login successful': { 'pt-BR': 'Login bem-sucedido', 'ko-KR': '로그인 성공', 'ar-AE': 'تم تسجيل الدخول بنجاح' },
  'Registration successful': { 'pt-BR': 'Registro bem-sucedido', 'ko-KR': '회원가입 성공', 'ar-AE': 'تم التسجيل بنجاح' },
  'Password incorrect': { 'pt-BR': 'Senha incorreta', 'ko-KR': '비밀번호 오류', 'ar-AE': 'كلمة المرور غير صحيحة' },
  'Account disabled': { 'pt-BR': 'Conta desativada', 'ko-KR': '계정 비활성화', 'ar-AE': 'الحساب معطل' },
  'Verification code sent': { 'pt-BR': 'Código de verificação enviado', 'ko-KR': '인증 코드 전송됨', 'ar-AE': 'تم إرسال رمز التحقق' },
  'Invalid verification code': { 'pt-BR': 'Código de verificação inválido', 'ko-KR': '잘못된 인증 코드', 'ar-AE': 'رمز التحقق غير صالح' },
  
  // 业务术语
  'Blind Box': { 'pt-BR': 'Caixa Misteriosa', 'ko-KR': '블라인드 박스', 'ar-AE': 'صندوق أعمى' },
  'Lucky Bag': { 'pt-BR': 'Saco da Sorte', 'ko-KR': '럭키백', 'ar-AE': 'حقيبة الحظ' },
  'Welfare Pool': { 'pt-BR': 'Pool de Bem-Estar', 'ko-KR': '복지 풀', 'ar-AE': 'تجمع الرفاهية' },
  'Welfare Room': { 'pt-BR': 'Sala de Bem-Estar', 'ko-KR': '복지 룸', 'ar-AE': 'غرفة الرفاهية' },
  'Points Mall': { 'pt-BR': 'Loja de Pontos', 'ko-KR': '포인트 몰', 'ar-AE': 'مركز النقاط' },
  'Exchange Center': { 'pt-BR': 'Centro de Troca', 'ko-KR': '교환 센터', 'ar-AE': 'مركز التبادل' },
  'Withdrawal': { 'pt-BR': 'Saque', 'ko-KR': '출금', 'ar-AE': 'سحب' },
  'Recharge': { 'pt-BR': 'Recarga', 'ko-KR': '충전', 'ar-AE': 'شحن' },
  'Balance': { 'pt-BR': 'Saldo', 'ko-KR': '잔액', 'ar-AE': 'الرصيد' },
  'Integral': { 'pt-BR': 'Integral', 'ko-KR': '적분', 'ar-AE': 'تكامل' },
  'Commission': { 'pt-BR': 'Comissão', 'ko-KR': '수수료', 'ar-AE': 'عمولة' },
  'Invitation': { 'pt-BR': 'Convite', 'ko-KR': '초대', 'ar-AE': 'دعوة' },
  'Team': { 'pt-BR': 'Equipe', 'ko-KR': '팀', 'ar-AE': 'فريق' },
  'Ranking': { 'pt-BR': 'Classificação', 'ko-KR': '순위', 'ar-AE': 'ترتيب' },
  'Leaderboard': { 'pt-BR': 'Tabela de Classificação', 'ko-KR': '리더보드', 'ar-AE': 'لوحة المتصدرين' },
  'Prize Record': { 'pt-BR': 'Registro de Prêmios', 'ko-KR': '경품 기록', 'ar-AE': 'سجل الجوائز' },
  'Winning Record': { 'pt-BR': 'Registro de Vitórias', 'ko-KR': '당첨 기록', 'ar-AE': 'سجل الفوز' },
  'Transfer Record': { 'pt-BR': 'Registro de Transferência', 'ko-KR': '이체 기록', 'ar-AE': 'سجل التحويل' },
  'Shipping Address': { 'pt-BR': 'Endereço de Entrega', 'ko-KR': '배송 주소', 'ar-AE': 'عنوان الشحن' },
  'Recipient': { 'pt-BR': 'Destinatário', 'ko-KR': '수령인', 'ar-AE': 'المستلم' },
  'Phone Number': { 'pt-BR': 'Número de Telefone', 'ko-KR': '전화번호', 'ar-AE': 'رقم الهاتف' },
  'Detailed Address': { 'pt-BR': 'Endereço Detalhado', 'ko-KR': '상세 주소', 'ar-AE': 'العنوان التفصيلي' },
  'Postal Code': { 'pt-BR': 'Código Postal', 'ko-KR': '우편번호', 'ar-AE': 'الرمز البريدي' },
  
  // 状态
  'Pending': { 'pt-BR': 'Pendente', 'ko-KR': '대기 중', 'ar-AE': 'معلق' },
  'Processing': { 'pt-BR': 'Processando', 'ko-KR': '처리 중', 'ar-AE': 'جاري المعالجة' },
  'Completed': { 'pt-BR': 'Concluído', 'ko-KR': '완료', 'ar-AE': 'مكتمل' },
  'Cancelled': { 'pt-BR': 'Cancelado', 'ko-KR': '취소됨', 'ar-AE': 'ملغى' },
  'Failed': { 'pt-BR': 'Falhou', 'ko-KR': '실패', 'ar-AE': 'فشل' },
  'Success': { 'pt-BR': 'Sucesso', 'ko-KR': '성공', 'ar-AE': 'نجاح' },
  'Active': { 'pt-BR': 'Ativo', 'ko-KR': '활성', 'ar-AE': 'نشط' },
  'Inactive': { 'pt-BR': 'Inativo', 'ko-KR': '비활성', 'ar-AE': 'غير نشط' },
  'Enabled': { 'pt-BR': 'Habilitado', 'ko-KR': '활성화', 'ar-AE': 'مفعل' },
  'Disabled': { 'pt-BR': 'Desabilitado', 'ko-KR': '비활성화', 'ar-AE': 'معطل' },
  
  // 操作
  'Submit': { 'pt-BR': 'Enviar', 'ko-KR': '제출', 'ar-AE': 'إرسال' },
  'Cancel': { 'pt-BR': 'Cancelar', 'ko-KR': '취소', 'ar-AE': 'إلغاء' },
  'Confirm': { 'pt-BR': 'Confirmar', 'ko-KR': '확인', 'ar-AE': 'تأكيد' },
  'Delete': { 'pt-BR': 'Excluir', 'ko-KR': '삭제', 'ar-AE': 'حذف' },
  'Edit': { 'pt-BR': 'Editar', 'ko-KR': '편집', 'ar-AE': 'تعديل' },
  'Save': { 'pt-BR': 'Salvar', 'ko-KR': '저장', 'ar-AE': 'حفظ' },
  'Search': { 'pt-BR': 'Pesquisar', 'ko-KR': '검색', 'ar-AE': 'بحث' },
  'Filter': { 'pt-BR': 'Filtrar', 'ko-KR': '필터', 'ar-AE': 'تصفية' },
  'Reset': { 'pt-BR': 'Redefinir', 'ko-KR': '초기화', 'ar-AE': 'إعادة تعيين' },
  'Refresh': { 'pt-BR': 'Atualizar', 'ko-KR': '새로고침', 'ar-AE': 'تحديث' },
  'Download': { 'pt-BR': 'Baixar', 'ko-KR': '다운로드', 'ar-AE': 'تنزيل' },
  'Upload': { 'pt-BR': 'Carregar', 'ko-KR': '업로드', 'ar-AE': 'رفع' },
  'Export': { 'pt-BR': 'Exportar', 'ko-KR': '내보내기', 'ar-AE': 'تصدير' },
  'Import': { 'pt-BR': 'Importar', 'ko-KR': '가져오기', 'ar-AE': 'استيراد' },
  'Copy': { 'pt-BR': 'Copiar', 'ko-KR': '복사', 'ar-AE': 'نسخ' },
  'Share': { 'pt-BR': 'Compartilhar', 'ko-KR': '공유', 'ar-AE': 'مشاركة' },
  'Buy': { 'pt-BR': 'Comprar', 'ko-KR': '구매', 'ar-AE': 'شراء' },
  'Sell': { 'pt-BR': 'Vender', 'ko-KR': '판매', 'ar-AE': 'بيع' },
  'Exchange': { 'pt-BR': 'Trocar', 'ko-KR': '교환', 'ar-AE': 'تبادل' },
  'Withdraw': { 'pt-BR': 'Sacar', 'ko-KR': '출금', 'ar-AE': 'سحب' },
  'Recharge': { 'pt-BR': 'Recarregar', 'ko-KR': '충전', 'ar-AE': 'شحن' },
  'Transfer': { 'pt-BR': 'Transferir', 'ko-KR': '이체', 'ar-AE': 'تحويل' },
  'Gift': { 'pt-BR': 'Presente', 'ko-KR': '선물', 'ar-AE': 'هدية' },
  'Claim': { 'pt-BR': 'Resgatar', 'ko-KR': '청구', 'ar-AE': 'مطالبة' },
  'Receive': { 'pt-BR': 'Receber', 'ko-KR': '받기', 'ar-AE': 'استلام' },
  'Send': { 'pt-BR': 'Enviar', 'ko-KR': '보내기', 'ar-AE': 'إرسال' },
  'Open': { 'pt-BR': 'Abrir', 'ko-KR': '열기', 'ar-AE': 'فتح' },
  'Close': { 'pt-BR': 'Fechar', 'ko-KR': '닫기', 'ar-AE': 'إغلاق' },
  'Back': { 'pt-BR': 'Voltar', 'ko-KR': '뒤로', 'ar-AE': 'رجوع' },
  'Next': { 'pt-BR': 'Próximo', 'ko-KR': '다음', 'ar-AE': 'التالي' },
  'Previous': { 'pt-BR': 'Anterior', 'ko-KR': '이전', 'ar-AE': 'السابق' },
  'More': { 'pt-BR': 'Mais', 'ko-KR': '더보기', 'ar-AE': 'المزيد' },
  'All': { 'pt-BR': 'Todos', 'ko-KR': '전체', 'ar-AE': 'الكل' },
  'None': { 'pt-BR': 'Nenhum', 'ko-KR': '없음', 'ar-AE': 'لا شيء' },
  
  // 提示
  'Loading...': { 'pt-BR': 'Carregando...', 'ko-KR': '로딩 중...', 'ar-AE': 'جاري التحميل...' },
  'No data': { 'pt-BR': 'Sem dados', 'ko-KR': '데이터 없음', 'ar-AE': 'لا توجد بيانات' },
  'No results found': { 'pt-BR': 'Nenhum resultado encontrado', 'ko-KR': '결과 없음', 'ar-AE': 'لم يتم العثور على نتائج' },
  'Please wait': { 'pt-BR': 'Por favor, aguarde', 'ko-KR': '잠시만 기다려주세요', 'ar-AE': 'يرجى الانتظار' },
  'Operation successful': { 'pt-BR': 'Operação bem-sucedida', 'ko-KR': '작업 성공', 'ar-AE': 'العملية ناجحة' },
  'Operation failed': { 'pt-BR': 'Falha na operação', 'ko-KR': '작업 실패', 'ar-AE': 'فشلت العملية' },
  'Are you sure?': { 'pt-BR': 'Tem certeza?', 'ko-KR': '확실합니까?', 'ar-AE': 'هل أنت متأكد؟' },
  'Confirm deletion': { 'pt-BR': 'Confirmar exclusão', 'ko-KR': '삭제 확인', 'ar-AE': 'تأكيد الحذف' },
  'This action cannot be undone': { 'pt-BR': 'Esta ação não pode ser desfeita', 'ko-KR': '이 작업은 되돌릴 수 없습니다', 'ar-AE': 'لا يمكن التراجع عن هذا الإجراء' },
  
  // 表单验证
  'Required field': { 'pt-BR': 'Campo obrigatório', 'ko-KR': '필수 필드', 'ar-AE': 'حقل مطلوب' },
  'Invalid format': { 'pt-BR': 'Formato inválido', 'ko-KR': '잘못된 형식', 'ar-AE': 'تنسيق غير صالح' },
  'Minimum length': { 'pt-BR': 'Comprimento mínimo', 'ko-KR': '최소 길이', 'ar-AE': 'الحد الأدنى للطول' },
  'Maximum length': { 'pt-BR': 'Comprimento máximo', 'ko-KR': '최대 길이', 'ar-AE': 'الحد الأقصى للطول' },
  'Invalid email': { 'pt-BR': 'E-mail inválido', 'ko-KR': '잘못된 이메일', 'ar-AE': 'بريد إلكتروني غير صالح' },
  'Invalid phone number': { 'pt-BR': 'Número de telefone inválido', 'ko-KR': '잘못된 전화번호', 'ar-AE': 'رقم هاتف غير صالح' },
  'Password too short': { 'pt-BR': 'Senha muito curta', 'ko-KR': '비밀번호가 너무 짧습니다', 'ar-AE': 'كلمة المرور قصيرة جداً' },
  'Passwords do not match': { 'pt-BR': 'As senhas não coincidem', 'ko-KR': '비밀번호가 일치하지 않습니다', 'ar-AE': 'كلمات المرور غير متطابقة' },
};

function loadLocale(locale) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content);
}

function saveLocale(locale, data) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
}

function getAllKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys.push(...getAllKeys(value, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

function getValue(obj, keyPath) {
  const parts = keyPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function setValue(obj, keyPath, value) {
  const parts = keyPath.split('.');
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (current[part] === undefined) current[part] = {};
    current = current[part];
  }
  current[parts[parts.length - 1]] = value;
}

function isEnglishCandidate(value) {
  if (typeof value !== 'string') return false;
  if (value.length <= 12) return false;
  return /^[a-zA-Z0-9\s\p{P}]+$/u.test(value);
}

const enData = loadLocale('en-US');
const targetLocales = ['pt-BR', 'ko-KR', 'ar-AE'];

// 合并词典
const ALL_TRANSLATIONS = { ...TRANSLATIONS, ...EXTRA_TRANSLATIONS };

const stats = {};

for (const locale of targetLocales) {
  const localeData = loadLocale(locale);
  const keys = getAllKeys(localeData);
  let translated = 0;
  let skipped = 0;
  let notFound = 0;
  
  for (const key of keys) {
    const localeValue = getValue(localeData, key);
    const enValue = getValue(enData, key);
    
    if (typeof localeValue === 'string' && typeof enValue === 'string') {
      if (localeValue === enValue && isEnglishCandidate(localeValue)) {
        // 查找翻译
        const translation = ALL_TRANSLATIONS[enValue];
        if (translation && translation[locale]) {
          setValue(localeData, key, translation[locale]);
          translated++;
        } else {
          notFound++;
        }
      }
    }
  }
  
  // 保存更新后的 locale
  saveLocale(locale, localeData);
  
  stats[locale] = { translated, notFound };
  console.log(`${locale}: 翻译 ${translated} 条, 未找到 ${notFound} 条`);
}

// 保存统计
const statsPath = path.join(EVIDENCE_DIR, 'r15-p1-05-translation-stats.json');
fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
console.log(`\n统计保存: ${statsPath}`);

#!/usr/bin/env node
/**
 * R15-P1-05: 补充翻译 - 处理所有与英文相同的条目
 * 
 * 这个脚本读取 en-US 作为参考，为 pt-BR/ko-KR/ar-AE 中所有与英文相同的条目
 * 添加翻译。翻译来源包括：
 * 1. 主翻译词典 r15-i18n-dictionary.cjs
 * 2. 补充词典（本文件中的 SUPPLEMENT 对象）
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

// 补充翻译词典 - 针对未翻译的 638 个条目
const SUPPLEMENT = {
  // 导航
  'Check-in': { 'pt-BR': 'Check-in', 'ko-KR': '체크인', 'ar-AE': 'تسجيل الوصول' },
  'Credits': { 'pt-BR': 'Créditos', 'ko-KR': '크레딧', 'ar-AE': 'أرصدة' },
  'My earnings': { 'pt-BR': 'Meus ganhos', 'ko-KR': '내 수익', 'ar-AE': 'أرباحي' },
  'Promo code': { 'pt-BR': 'Código promocional', 'ko-KR': '프로모션 코드', 'ar-AE': 'رمز ترويجي' },
  'Welfare pool': { 'pt-BR': 'Pool de bem-estar', 'ko-KR': '복지 풀', 'ar-AE': 'تجمع الرفاهية' },
  'Box detail': { 'pt-BR': 'Detalhes da caixa', 'ko-KR': '박스 세부사항', 'ar-AE': 'تفاصيل الصندوق' },
  'Change box': { 'pt-BR': 'Mudar caixa', 'ko-KR': '박스 변경', 'ar-AE': 'تغيير الصندوق' },
  'Leaderboard': { 'pt-BR': 'Classificação', 'ko-KR': '리더보드', 'ar-AE': 'لوحة المتصدرين' },
  'Pickup order': { 'pt-BR': 'Pedido de retirada', 'ko-KR': '픽업 주문', 'ar-AE': 'طلب الاستلام' },
  'Transfer log': { 'pt-BR': 'Registro de transferência', 'ko-KR': '이체 기록', 'ar-AE': 'سجل التحويل' },
  'Risk notice': { 'pt-BR': 'Aviso de risco', 'ko-KR': '위험 경고', 'ar-AE': 'تنبيه المخاطر' },
  
  // 登录
  'Welcome': { 'pt-BR': 'Bem-vindo', 'ko-KR': '환영합니다', 'ar-AE': 'مرحباً' },
  'Email code': { 'pt-BR': 'Código de e-mail', 'ko-KR': '이메일 코드', 'ar-AE': 'رمز البريد الإلكتروني' },
  'Email login': { 'pt-BR': 'Login por e-mail', 'ko-KR': '이메일 로그인', 'ar-AE': 'تسجيل الدخول بالبريد الإلكتروني' },
  'Email signup': { 'pt-BR': 'Cadastro por e-mail', 'ko-KR': '이메일 가입', 'ar-AE': 'التسجيل بالبريد الإلكتروني' },
  'WeChat login': { 'pt-BR': 'Login com WeChat', 'ko-KR': 'WeChat 로그인', 'ar-AE': 'تسجيل الدخول بـ WeChat' },
  'Phone number': { 'pt-BR': 'Número de telefone', 'ko-KR': '전화번호', 'ar-AE': 'رقم الهاتف' },
  'Get code': { 'pt-BR': 'Obter código', 'ko-KR': '코드 받기', 'ar-AE': 'الحصول على الرمز' },
  'Signup code': { 'pt-BR': 'Código de cadastro', 'ko-KR': '가입 코드', 'ar-AE': 'رمز التسجيل' },
  'Use email': { 'pt-BR': 'Usar e-mail', 'ko-KR': '이메일 사용', 'ar-AE': 'استخدام البريد الإلكتروني' },
  'Password': { 'pt-BR': 'Senha', 'ko-KR': '비밀번호', 'ar-AE': 'كلمة المرور' },
  'Confirm password': { 'pt-BR': 'Confirmar senha', 'ko-KR': '비밀번호 확인', 'ar-AE': 'تأكيد كلمة المرور' },
  'Forgot password?': { 'pt-BR': 'Esqueceu a senha?', 'ko-KR': '비밀번호를 잊으셨나요?', 'ar-AE': 'نسيت كلمة المرور؟' },
  'Sign in': { 'pt-BR': 'Entrar', 'ko-KR': '로그인', 'ar-AE': 'تسجيل الدخول' },
  'Sign up': { 'pt-BR': 'Cadastrar', 'ko-KR': '회원가입', 'ar-AE': 'التسجيل' },
  'Or': { 'pt-BR': 'Ou', 'ko-KR': '또는', 'ar-AE': 'أو' },
  'Agree to': { 'pt-BR': 'Concordo com', 'ko-KR': '동의합니다', 'ar-AE': 'أوافق على' },
  'Terms of Service': { 'pt-BR': 'Termos de Serviço', 'ko-KR': '서비스 약관', 'ar-AE': 'شروط الخدمة' },
  'Privacy Policy': { 'pt-BR': 'Política de Privacidade', 'ko-KR': '개인정보 정책', 'ar-AE': 'سياسة الخصوصية' },
  
  // 首页
  'Home': { 'pt-BR': 'Início', 'ko-KR': '홈', 'ar-AE': 'الرئيسية' },
  'Game': { 'pt-BR': 'Jogo', 'ko-KR': '게임', 'ar-AE': 'لعبة' },
  'Shop': { 'pt-BR': 'Loja', 'ko-KR': '상점', 'ar-AE': 'متجر' },
  'Warehouse': { 'pt-BR': 'Depósito', 'ko-KR': '창고', 'ar-AE': 'مستودع' },
  'Profile': { 'pt-BR': 'Perfil', 'ko-KR': '프로필', 'ar-AE': 'الملف الشخصي' },
  'Balance': { 'pt-BR': 'Saldo', 'ko-KR': '잔액', 'ar-AE': 'الرصيد' },
  'Recharge': { 'pt-BR': 'Recarregar', 'ko-KR': '충전', 'ar-AE': 'شحن' },
  'Withdraw': { 'pt-BR': 'Sacar', 'ko-KR': '출금', 'ar-AE': 'سحب' },
  'Top up': { 'pt-BR': 'Recarregar', 'ko-KR': '충전', 'ar-AE': 'شحن' },
  
  // 一番赏
  'Ichiban Kuji': { 'pt-BR': 'Ichiban Kuji', 'ko-KR': '이치반쿠지', 'ar-AE': 'إيتشيبان كوجي' },
  'Draw': { 'pt-BR': 'Sortear', 'ko-KR': '뽑기', 'ar-AE': 'سحب' },
  'Prize': { 'pt-BR': 'Prêmio', 'ko-KR': '경품', 'ar-AE': 'جائزة' },
  'Remaining': { 'pt-BR': 'Restante', 'ko-KR': '남은', 'ar-AE': 'متبقي' },
  'Total': { 'pt-BR': 'Total', 'ko-KR': '총', 'ar-AE': 'الإجمالي' },
  'Sold out': { 'pt-BR': 'Esgotado', 'ko-KR': '매진', 'ar-AE': 'نفد' },
  'Preparing your prize~': { 'pt-BR': 'Preparando seu prêmio~', 'ko-KR': '상품을 준비 중입니다~', 'ar-AE': 'جاري تحضير جائزتك~' },
  
  // 合规
  'For users aged {min_age}+ only': { 'pt-BR': 'Apenas para usuários com {min_age}+ anos', 'ko-KR': '{min_age}세 이상 사용자만', 'ar-AE': 'للمستخدمين بعمر {min_age}+ فقط' },
  'Balance is non-refundable. Free shipping for 5+ items.': { 'pt-BR': 'O saldo não é reembolsável. Frete grátis para 5+ itens.', 'ko-KR': '잔액은 환불되지 않습니다. 5개 이상 무료 배송.', 'ar-AE': 'الرصيد غير قابل للاسترداد. شحن مجاني لـ 5+ عناصر.' },
  
  // 优惠券
  'Spend {amount}+ to use': { 'pt-BR': 'Gaste {amount}+ para usar', 'ko-KR': '{amount}+ 지출 시 사용', 'ar-AE': 'أنفق {amount}+ للاستخدام' },
  'Coupon': { 'pt-BR': 'Cupom', 'ko-KR': '쿠폰', 'ar-AE': 'قسيمة' },
  'Available': { 'pt-BR': 'Disponível', 'ko-KR': '사용 가능', 'ar-AE': 'متاح' },
  'Unavailable': { 'pt-BR': 'Indisponível', 'ko-KR': '사용 불가', 'ar-AE': 'غير متاح' },
  
  // 仓库
  'Safe box': { 'pt-BR': 'Cofre', 'ko-KR': '금고', 'ar-AE': 'الخزانة' },
  'Move in': { 'pt-BR': 'Mover para dentro', 'ko-KR': '안으로 이동', 'ar-AE': 'نقل إلى الداخل' },
  'Move out': { 'pt-BR': 'Mover para fora', 'ko-KR': '밖으로 이동', 'ar-AE': 'نقل إلى الخارج' },
  
  // 订单
  'Order': { 'pt-BR': 'Pedido', 'ko-KR': '주문', 'ar-AE': 'طلب' },
  'Order details': { 'pt-BR': 'Detalhes do pedido', 'ko-KR': '주문 세부사항', 'ar-AE': 'تفاصيل الطلب' },
  'Order number': { 'pt-BR': 'Número do pedido', 'ko-KR': '주문 번호', 'ar-AE': 'رقم الطلب' },
  'Order status': { 'pt-BR': 'Status do pedido', 'ko-KR': '주문 상태', 'ar-AE': 'حالة الطلب' },
  'Order time': { 'pt-BR': 'Hora do pedido', 'ko-KR': '주문 시간', 'ar-AE': 'وقت الطلب' },
  'Payment method': { 'pt-BR': 'Método de pagamento', 'ko-KR': '결제 방법', 'ar-AE': 'طريقة الدفع' },
  'Payment time': { 'pt-BR': 'Hora do pagamento', 'ko-KR': '결제 시간', 'ar-AE': 'وقت الدفع' },
  'Shipment': { 'pt-BR': 'Remessa', 'ko-KR': '배송', 'ar-AE': 'شحنة' },
  'Delivery': { 'pt-BR': 'Entrega', 'ko-KR': '배송', 'ar-AE': 'تسليم' },
  'Recipient': { 'pt-BR': 'Destinatário', 'ko-KR': '수령인', 'ar-AE': 'المستلم' },
  'Phone': { 'pt-BR': 'Telefone', 'ko-KR': '전화', 'ar-AE': 'هاتف' },
  'Address': { 'pt-BR': 'Endereço', 'ko-KR': '주소', 'ar-AE': 'عنوان' },
  
  // 地址
  'Shipping address': { 'pt-BR': 'Endereço de entrega', 'ko-KR': '배송 주소', 'ar-AE': 'عنوان الشحن' },
  'Add address': { 'pt-BR': 'Adicionar endereço', 'ko-KR': '주소 추가', 'ar-AE': 'إضافة عنوان' },
  'Edit address': { 'pt-BR': 'Editar endereço', 'ko-KR': '주소 편집', 'ar-AE': 'تحرير العنوان' },
  'Delete address': { 'pt-BR': 'Excluir endereço', 'ko-KR': '주소 삭제', 'ar-AE': 'حذف العنوان' },
  'Set default': { 'pt-BR': 'Definir como padrão', 'ko-KR': '기본으로 설정', 'ar-AE': 'تعيين كافتراضي' },
  'Name': { 'pt-BR': 'Nome', 'ko-KR': '이름', 'ar-AE': 'اسم' },
  'Province': { 'pt-BR': 'Província', 'ko-KR': '시/도', 'ar-AE': 'مقاطعة' },
  'City': { 'pt-BR': 'Cidade', 'ko-KR': '시', 'ar-AE': 'مدينة' },
  'District': { 'pt-BR': 'Distrito', 'ko-KR': '구/군', 'ar-AE': 'منطقة' },
  'Detailed address': { 'pt-BR': 'Endereço detalhado', 'ko-KR': '상세 주소', 'ar-AE': 'العنوان التفصيلي' },
  'Postal code': { 'pt-BR': 'Código postal', 'ko-KR': '우편번호', 'ar-AE': 'الرمز البريدي' },
  
  // 提现
  'Withdrawal': { 'pt-BR': 'Saque', 'ko-KR': '출금', 'ar-AE': 'سحب' },
  'Withdrawal amount': { 'pt-BR': 'Valor do saque', 'ko-KR': '출금 금액', 'ar-AE': 'مبلغ السحب' },
  'Withdrawal fee': { 'pt-BR': 'Taxa de saque', 'ko-KR': '출금 수수료', 'ar-AE': 'رسوم السحب' },
  'Actual amount': { 'pt-BR': 'Valor real', 'ko-KR': '실제 금액', 'ar-AE': 'المبلغ الفعلي' },
  'Withdrawal account': { 'pt-BR': 'Conta de saque', 'ko-KR': '출금 계좌', 'ar-AE': 'حساب السحب' },
  'Bank card': { 'pt-BR': 'Cartão bancário', 'ko-KR': '은행 카드', 'ar-AE': 'بطاقة بنكية' },
  'Account name': { 'pt-BR': 'Nome da conta', 'ko-KR': '계좌 이름', 'ar-AE': 'اسم الحساب' },
  'Bank name': { 'pt-BR': 'Nome do banco', 'ko-KR': '은행 이름', 'ar-AE': 'اسم البنك' },
  'Branch': { 'pt-BR': 'Agência', 'ko-KR': '지점', 'ar-AE': 'فرع' },
  'Withdrawal record': { 'pt-BR': 'Registro de saque', 'ko-KR': '출금 기록', 'ar-AE': 'سجل السحب' },
  'Fee: ¥{fee}, credited: ¥{actual}': { 'pt-BR': 'Taxa: ¥{fee}, creditado: ¥{actual}', 'ko-KR': '수수료: ¥{fee}, 적립: ¥{actual}', 'ar-AE': 'الرسوم: ¥{fee}، المعتمد: ¥{actual}' },
  
  // 充值
  'Recharge amount': { 'pt-BR': 'Valor da recarga', 'ko-KR': '충전 금액', 'ar-AE': 'مبلغ الشحن' },
  'Recharge method': { 'pt-BR': 'Método de recarga', 'ko-KR': '충전 방법', 'ar-AE': 'طريقة الشحن' },
  'Recharge record': { 'pt-BR': 'Registro de recarga', 'ko-KR': '충전 기록', 'ar-AE': 'سجل الشحن' },
  'Recharge successful': { 'pt-BR': 'Recarga bem-sucedida', 'ko-KR': '충전 성공', 'ar-AE': 'تم الشحن بنجاح' },
  'Recharge failed': { 'pt-BR': 'Falha na recarga', 'ko-KR': '충전 실패', 'ar-AE': 'فشل الشحن' },
  
  // 礼物
  'Gift': { 'pt-BR': 'Presente', 'ko-KR': '선물', 'ar-AE': 'هدية' },
  'Send gift': { 'pt-BR': 'Enviar presente', 'ko-KR': '선물 보내기', 'ar-AE': 'إرسال هدية' },
  'Receive gift': { 'pt-BR': 'Receber presente', 'ko-KR': '선물 받기', 'ar-AE': 'استلام هدية' },
  'Gift record': { 'pt-BR': 'Registro de presentes', 'ko-KR': '선물 기록', 'ar-AE': 'سجل الهدايا' },
  
  // 活动
  'Activity': { 'pt-BR': 'Atividade', 'ko-KR': '활동', 'ar-AE': 'نشاط' },
  'Activity rules': { 'pt-BR': 'Regras da atividade', 'ko-KR': '활동 규칙', 'ar-AE': 'قواعد النشاط' },
  'Event': { 'pt-BR': 'Evento', 'ko-KR': '이벤트', 'ar-AE': 'حدث' },
  'Promotion': { 'pt-BR': 'Promoção', 'ko-KR': '프로모션', 'ar-AE': 'ترويج' },
  'Discount': { 'pt-BR': 'Desconto', 'ko-KR': '할인', 'ar-AE': 'خصم' },
  'Streak bonus! +{points} points': { 'pt-BR': 'Bônus de sequência! +{points} pontos', 'ko-KR': '연속 보너스! +{points} 포인트', 'ar-AE': 'مكافأة السلسلة! +{points} نقطة' },
  
  // 福利
  'Welfare': { 'pt-BR': 'Bem-estar', 'ko-KR': '복지', 'ar-AE': 'رفاهية' },
  'Welfare room': { 'pt-BR': 'Sala de bem-estar', 'ko-KR': '복지 룸', 'ar-AE': 'غرفة الرفاهية' },
  'Create room': { 'pt-BR': 'Criar sala', 'ko-KR': '방 만들기', 'ar-AE': 'إنشاء غرفة' },
  'Join room': { 'pt-BR': 'Entrar na sala', 'ko-KR': '방 참여', 'ar-AE': 'الانضمام إلى الغرفة' },
  'Room name': { 'pt-BR': 'Nome da sala', 'ko-KR': '방 이름', 'ar-AE': 'اسم الغرفة' },
  'Room description': { 'pt-BR': 'Descrição da sala', 'ko-KR': '방 설명', 'ar-AE': 'وصف الغرفة' },
  'Room members': { 'pt-BR': 'Membros da sala', 'ko-KR': '방 멤버', 'ar-AE': 'أعضاء الغرفة' },
  'Room pool': { 'pt-BR': 'Pool da sala', 'ko-KR': '방 풀', 'ar-AE': 'تجمع الغرفة' },
  
  // 任务
  'Task': { 'pt-BR': 'Tarefa', 'ko-KR': '작업', 'ar-AE': 'مهمة' },
  'Daily task': { 'pt-BR': 'Tarefa diária', 'ko-KR': '일일 작업', 'ar-AE': 'مهمة يومية' },
  'Weekly task': { 'pt-BR': 'Tarefa semanal', 'ko-KR': '주간 작업', 'ar-AE': 'مهمة أسبوعية' },
  'Task reward': { 'pt-BR': 'Recompensa da tarefa', 'ko-KR': '작업 보상', 'ar-AE': 'مكافأة المهمة' },
  'Claim reward': { 'pt-BR': 'Resgatar recompensa', 'ko-KR': '보상 청구', 'ar-AE': 'المطالبة بالمكافأة' },
  'Completed': { 'pt-BR': 'Concluído', 'ko-KR': '완료', 'ar-AE': 'مكتمل' },
  'Incomplete': { 'pt-BR': 'Incompleto', 'ko-KR': '미완료', 'ar-AE': 'غير مكتمل' },
  
  // 邀请
  'Invite': { 'pt-BR': 'Convidar', 'ko-KR': '초대', 'ar-AE': 'دعوة' },
  'Invite friends': { 'pt-BR': 'Convidar amigos', 'ko-KR': '친구 초대', 'ar-AE': 'دعوة الأصدقاء' },
  'Invitation code': { 'pt-BR': 'Código de convite', 'ko-KR': '초대 코드', 'ar-AE': 'رمز الدعوة' },
  'Copy invitation link': { 'pt-BR': 'Copiar link de convite', 'ko-KR': '초대 링크 복사', 'ar-AE': 'نسخ رابط الدعوة' },
  'Invite reward': { 'pt-BR': 'Recompensa de convite', 'ko-KR': '초대 보상', 'ar-AE': 'مكافأة الدعوة' },
  'Invited friends': { 'pt-BR': 'Amigos convidados', 'ko-KR': '초대한 친구', 'ar-AE': 'الأصدقاء المدعوون' },
  
  // 团队
  'Team': { 'pt-BR': 'Equipe', 'ko-KR': '팀', 'ar-AE': 'فريق' },
  'Team members': { 'pt-BR': 'Membros da equipe', 'ko-KR': '팀 멤버', 'ar-AE': 'أعضاء الفريق' },
  'Team performance': { 'pt-BR': 'Desempenho da equipe', 'ko-KR': '팀 성과', 'ar-AE': 'أداء الفريق' },
  'Direct members': { 'pt-BR': 'Membros diretos', 'ko-KR': '직접 멤버', 'ar-AE': 'الأعضاء المباشرون' },
  'Indirect members': { 'pt-BR': 'Membros indiretos', 'ko-KR': '간접 멤버', 'ar-AE': 'الأعضاء غير المباشرون' },
  
  // 设置
  'Settings': { 'pt-BR': 'Configurações', 'ko-KR': '설정', 'ar-AE': 'إعدادات' },
  'Account security': { 'pt-BR': 'Segurança da conta', 'ko-KR': '계정 보안', 'ar-AE': 'أمان الحساب' },
  'Change password': { 'pt-BR': 'Alterar senha', 'ko-KR': '비밀번호 변경', 'ar-AE': 'تغيير كلمة المرور' },
  'Language': { 'pt-BR': 'Idioma', 'ko-KR': '언어', 'ar-AE': 'لغة' },
  'Theme': { 'pt-BR': 'Tema', 'ko-KR': '테마', 'ar-AE': 'سمة' },
  'Dark mode': { 'pt-BR': 'Modo escuro', 'ko-KR': '다크 모드', 'ar-AE': 'الوضع الداكن' },
  'Light mode': { 'pt-BR': 'Modo claro', 'ko-KR': '라이트 모드', 'ar-AE': 'الوضع الفاتح' },
  'About': { 'pt-BR': 'Sobre', 'ko-KR': '정보', 'ar-AE': 'حول' },
  'Version': { 'pt-BR': 'Versão', 'ko-KR': '버전', 'ar-AE': 'إصدار' },
  'Logout': { 'pt-BR': 'Sair', 'ko-KR': '로그아웃', 'ar-AE': 'تسجيل الخروج' },
  
  // 个人信息
  'Nickname': { 'pt-BR': 'Apelido', 'ko-KR': '별명', 'ar-AE': 'لقب' },
  'Avatar': { 'pt-BR': 'Avatar', 'ko-KR': '아바타', 'ar-AE': 'الصورة الرمزية' },
  'Edit profile': { 'pt-BR': 'Editar perfil', 'ko-KR': '프로필 편집', 'ar-AE': 'تحرير الملف الشخصي' },
  'Member level': { 'pt-BR': 'Nível de membro', 'ko-KR': '회원 등급', 'ar-AE': 'مستوى العضو' },
  'VIP level': { 'pt-BR': 'Nível VIP', 'ko-KR': 'VIP 등급', 'ar-AE': 'مستوى VIP' },
  'Growth value': { 'pt-BR': 'Valor de crescimento', 'ko-KR': '성장 가치', 'ar-AE': 'قيمة النمو' },
  'Upgrade': { 'pt-BR': 'Upgrade', 'ko-KR': '업그레이드', 'ar-AE': 'ترقية' },
  
  // 消息
  'Message': { 'pt-BR': 'Mensagem', 'ko-KR': '메시지', 'ar-AE': 'رسالة' },
  'Notification': { 'pt-BR': 'Notificação', 'ko-KR': '알림', 'ar-AE': 'إشعار' },
  'System message': { 'pt-BR': 'Mensagem do sistema', 'ko-KR': '시스템 메시지', 'ar-AE': 'رسالة النظام' },
  'Read all': { 'pt-BR': 'Marcar todas como lidas', 'ko-KR': '모두 읽음으로 표시', 'ar-AE': 'تحديد الكل كمقروء' },
  'Delete all': { 'pt-BR': 'Excluir todas', 'ko-KR': '모두 삭제', 'ar-AE': 'حذف الكل' },
  
  // 反馈
  'Feedback': { 'pt-BR': 'Feedback', 'ko-KR': '피드백', 'ar-AE': 'تعليقات' },
  'Submit feedback': { 'pt-BR': 'Enviar feedback', 'ko-KR': '피드백 제출', 'ar-AE': 'إرسال التعليقات' },
  'Feedback type': { 'pt-BR': 'Tipo de feedback', 'ko-KR': '피드백 유형', 'ar-AE': 'نوع التعليقات' },
  'Feedback content': { 'pt-BR': 'Conteúdo do feedback', 'ko-KR': '피드백 내용', 'ar-AE': 'محتوى التعليقات' },
  'Contact': { 'pt-BR': 'Contato', 'ko-KR': '연락처', 'ar-AE': 'اتصال' },
  
  // 客服
  'Customer service': { 'pt-BR': 'Atendimento ao cliente', 'ko-KR': '고객 서비스', 'ar-AE': 'خدمة العملاء' },
  'Online service': { 'pt-BR': 'Atendimento online', 'ko-KR': '온라인 서비스', 'ar-AE': 'الخدمة عبر الإنترنت' },
  'Service hours': { 'pt-BR': 'Horário de atendimento', 'ko-KR': '서비스 시간', 'ar-AE': 'ساعات الخدمة' },
  
  // 协议
  'Agreement': { 'pt-BR': 'Acordo', 'ko-KR': '계약', 'ar-AE': 'اتفاقية' },
  'User agreement': { 'pt-BR': 'Acordo do usuário', 'ko-KR': '사용자 계약', 'ar-AE': 'اتفاقية المستخدم' },
  'Privacy agreement': { 'pt-BR': 'Acordo de privacidade', 'ko-KR': '개인정보 계약', 'ar-AE': 'اتفاقية الخصوصية' },
  'Recharge agreement': { 'pt-BR': 'Acordo de recarga', 'ko-KR': '충전 계약', 'ar-AE': 'اتفاقية الشحن' },
  'Withdrawal agreement': { 'pt-BR': 'Acordo de saque', 'ko-KR': '출금 계약', 'ar-AE': 'اتفاقية السحب' },
  
  // 帮助
  'Help': { 'pt-BR': 'Ajuda', 'ko-KR': '도움말', 'ar-AE': 'مساعدة' },
  'FAQ': { 'pt-BR': 'FAQ', 'ko-KR': 'FAQ', 'ar-AE': 'الأسئلة الشائعة' },
  'Help center': { 'pt-BR': 'Central de ajuda', 'ko-KR': '도움말 센터', 'ar-AE': 'مركز المساعدة' },
  
  // 时间格式
  '{d}d {h}h {m}m {s}s': { 'pt-BR': '{d}d {h}h {m}m {s}s', 'ko-KR': '{d}일 {h}시간 {m}분 {s}초', 'ar-AE': '{d}يوم {h}ساعة {m}دقيقة {s}ثانية' },
  '{h}h {m}m {s}s': { 'pt-BR': '{h}h {m}m {s}s', 'ko-KR': '{h}시간 {m}분 {s}초', 'ar-AE': '{h}ساعة {m}دقيقة {s}ثانية' },
  '{current}/{total}': { 'pt-BR': '{current}/{total}', 'ko-KR': '{current}/{total}', 'ar-AE': '{current}/{total}' },
  
  // 投诉
  'Standard complaints: handled within 1-3 business days': { 'pt-BR': 'Reclamações padrão: tratadas em 1-3 dias úteis', 'ko-KR': '일반 불만: 1-3 영업일 내 처리', 'ar-AE': 'الشكاوى القياسية: تُعالج خلال 1-3 أيام عمل' },
  'Complaint': { 'pt-BR': 'Reclamação', 'ko-KR': '불만', 'ar-AE': 'شكوى' },
  'Complaint reason': { 'pt-BR': 'Motivo da reclamação', 'ko-KR': '불만 사유', 'ar-AE': 'سبب الشكوى' },
  'Complaint description': { 'pt-BR': 'Descrição da reclamação', 'ko-KR': '불만 설명', 'ar-AE': 'وصف الشكوى' },
  'Complaint status': { 'pt-BR': 'Status da reclamação', 'ko-KR': '불만 상태', 'ar-AE': 'حالة الشكوى' },
  'Complaint time': { 'pt-BR': 'Hora da reclamação', 'ko-KR': '불만 시간', 'ar-AE': 'وقت الشكوى' },
  
  // 其他常见
  'Loading': { 'pt-BR': 'Carregando', 'ko-KR': '로딩 중', 'ar-AE': 'جاري التحميل' },
  'Please wait...': { 'pt-BR': 'Por favor, aguarde...', 'ko-KR': '잠시만 기다려주세요...', 'ar-AE': 'يرجى الانتظار...' },
  'No more data': { 'pt-BR': 'Não há mais dados', 'ko-KR': '더 이상 데이터 없음', 'ar-AE': 'لا توجد بيانات أخرى' },
  'Pull to refresh': { 'pt-BR': 'Puxe para atualizar', 'ko-KR': '당겨서 새로고침', 'ar-AE': 'اسحب للتحديث' },
  'Release to refresh': { 'pt-BR': 'Solte para atualizar', 'ko-KR': '놓아서 새로고침', 'ar-AE': 'حرر للتحديث' },
  'Refreshing...': { 'pt-BR': 'Atualizando...', 'ko-KR': '새로고침 중...', 'ar-AE': 'جاري التحديث...' },
  'Load more': { 'pt-BR': 'Carregar mais', 'ko-KR': '더 불러오기', 'ar-AE': 'تحميل المزيد' },
  'Loading more...': { 'pt-BR': 'Carregando mais...', 'ko-KR': '더 불러오는 중...', 'ar-AE': 'جاري تحميل المزيد...' },
  
  // 确认/取消
  'Confirm': { 'pt-BR': 'Confirmar', 'ko-KR': '확인', 'ar-AE': 'تأكيد' },
  'Cancel': { 'pt-BR': 'Cancelar', 'ko-KR': '취소', 'ar-AE': 'إلغاء' },
  'OK': { 'pt-BR': 'OK', 'ko-KR': '확인', 'ar-AE': 'موافق' },
  'Yes': { 'pt-BR': 'Sim', 'ko-KR': '예', 'ar-AE': 'نعم' },
  'No': { 'pt-BR': 'Não', 'ko-KR': '아니오', 'ar-AE': 'لا' },
  'Save': { 'pt-BR': 'Salvar', 'ko-KR': '저장', 'ar-AE': 'حفظ' },
  'Delete': { 'pt-BR': 'Excluir', 'ko-KR': '삭제', 'ar-AE': 'حذف' },
  'Edit': { 'pt-BR': 'Editar', 'ko-KR': '편집', 'ar-AE': 'تعديل' },
  'Add': { 'pt-BR': 'Adicionar', 'ko-KR': '추가', 'ar-AE': 'إضافة' },
  'Remove': { 'pt-BR': 'Remover', 'ko-KR': '제거', 'ar-AE': 'إزالة' },
  'Copy': { 'pt-BR': 'Copiar', 'ko-KR': '복사', 'ar-AE': 'نسخ' },
  'Share': { 'pt-BR': 'Compartilhar', 'ko-KR': '공유', 'ar-AE': 'مشاركة' },
  'Search': { 'pt-BR': 'Pesquisar', 'ko-KR': '검색', 'ar-AE': 'بحث' },
  'Filter': { 'pt-BR': 'Filtrar', 'ko-KR': '필터', 'ar-AE': 'تصفية' },
  'Sort': { 'pt-BR': 'Ordenar', 'ko-KR': '정렬', 'ar-AE': 'فرز' },
  'Reset': { 'pt-BR': 'Redefinir', 'ko-KR': '초기화', 'ar-AE': 'إعادة تعيين' },
  'Refresh': { 'pt-BR': 'Atualizar', 'ko-KR': '새로고침', 'ar-AE': 'تحديث' },
  'Download': { 'pt-BR': 'Baixar', 'ko-KR': '다운로드', 'ar-AE': 'تنزيل' },
  'Upload': { 'pt-BR': 'Carregar', 'ko-KR': '업로드', 'ar-AE': 'رفع' },
  'Export': { 'pt-BR': 'Exportar', 'ko-KR': '내보내기', 'ar-AE': 'تصدير' },
  'Import': { 'pt-BR': 'Importar', 'ko-KR': '가져오기', 'ar-AE': 'استيراد' },
  
  // 数量/金额
  '{count}': { 'pt-BR': '{count}', 'ko-KR': '{count}', 'ar-AE': '{count}' },
  '{count} items': { 'pt-BR': '{count} itens', 'ko-KR': '{count}개 항목', 'ar-AE': '{count} عنصر' },
  '{count} people': { 'pt-BR': '{count} pessoas', 'ko-KR': '{count}명', 'ar-AE': '{count} أشخاص' },
  '{amount}': { 'pt-BR': '{amount}', 'ko-KR': '{amount}', 'ar-AE': '{amount}' },
  '{amount} coins': { 'pt-BR': '{amount} moedas', 'ko-KR': '{amount} 코인', 'ar-AE': '{amount} عملات' },
  '{amount} points': { 'pt-BR': '{amount} pontos', 'ko-KR': '{amount} 포인트', 'ar-AE': '{amount} نقطة' },
  
  // 状态
  'Pending': { 'pt-BR': 'Pendente', 'ko-KR': '대기 중', 'ar-AE': 'معلق' },
  'Processing': { 'pt-BR': 'Processando', 'ko-KR': '처리 중', 'ar-AE': 'جاري المعالجة' },
  'Shipped': { 'pt-BR': 'Enviado', 'ko-KR': '배송됨', 'ar-AE': 'تم الشحن' },
  'Delivered': { 'pt-BR': 'Entregue', 'ko-KR': '배송 완료', 'ar-AE': 'تم التسليم' },
  'Received': { 'pt-BR': 'Recebido', 'ko-KR': '수령됨', 'ar-AE': 'تم الاستلام' },
  'Completed': { 'pt-BR': 'Concluído', 'ko-KR': '완료', 'ar-AE': 'مكتمل' },
  'Cancelled': { 'pt-BR': 'Cancelado', 'ko-KR': '취소됨', 'ar-AE': 'ملغى' },
  'Failed': { 'pt-BR': 'Falhou', 'ko-KR': '실패', 'ar-AE': 'فشل' },
  'Success': { 'pt-BR': 'Sucesso', 'ko-KR': '성공', 'ar-AE': 'نجاح' },
  'Active': { 'pt-BR': 'Ativo', 'ko-KR': '활성', 'ar-AE': 'نشط' },
  'Inactive': { 'pt-BR': 'Inativo', 'ko-KR': '비활성', 'ar-AE': 'غير نشط' },
  'Expired': { 'pt-BR': 'Expirado', 'ko-KR': '만료됨', 'ar-AE': 'منتهي الصلاحية' },
  'Available': { 'pt-BR': 'Disponível', 'ko-KR': '사용 가능', 'ar-AE': 'متاح' },
  'Unavailable': { 'pt-BR': 'Indisponível', 'ko-KR': '사용 불가', 'ar-AE': 'غير متاح' },
  'Sold out': { 'pt-BR': 'Esgotado', 'ko-KR': '매진', 'ar-AE': 'نفد' },
  'Out of stock': { 'pt-BR': 'Sem estoque', 'ko-KR': '재고 없음', 'ar-AE': 'نفد المخزون' },
  'In stock': { 'pt-BR': 'Em estoque', 'ko-KR': '재고 있음', 'ar-AE': 'متوفر' },
  
  // 表单
  'Required': { 'pt-BR': 'Obrigatório', 'ko-KR': '필수', 'ar-AE': 'مطلوب' },
  'Optional': { 'pt-BR': 'Opcional', 'ko-KR': '선택', 'ar-AE': 'اختياري' },
  'Placeholder': { 'pt-BR': 'Texto de exemplo', 'ko-KR': '플레이스홀더', 'ar-AE': 'نص توضيحي' },
  'Maximum': { 'pt-BR': 'Máximo', 'ko-KR': '최대', 'ar-AE': 'الحد الأقصى' },
  'Minimum': { 'pt-BR': 'Mínimo', 'ko-KR': '최소', 'ar-AE': 'الحد الأدنى' },
  
  // 错误
  'Network error': { 'pt-BR': 'Erro de rede', 'ko-KR': '네트워크 오류', 'ar-AE': 'خطأ في الشبكة' },
  'Server error': { 'pt-BR': 'Erro do servidor', 'ko-KR': '서버 오류', 'ar-AE': 'خطأ في الخادم' },
  'Unknown error': { 'pt-BR': 'Erro desconhecido', 'ko-KR': '알 수 없는 오류', 'ar-AE': 'خطأ غير معروف' },
  'Try again': { 'pt-BR': 'Tentar novamente', 'ko-KR': '다시 시도', 'ar-AE': 'حاول مرة أخرى' },
  'Please try again later': { 'pt-BR': 'Por favor, tente novamente mais tarde', 'ko-KR': '나중에 다시 시도해 주세요', 'ar-AE': 'يرجى المحاولة مرة أخرى لاحقًا' },
  
  // 日期
  'Today': { 'pt-BR': 'Hoje', 'ko-KR': '오늘', 'ar-AE': 'اليوم' },
  'Yesterday': { 'pt-BR': 'Ontem', 'ko-KR': '어제', 'ar-AE': 'أمس' },
  'Tomorrow': { 'pt-BR': 'Amanhã', 'ko-KR': '내일', 'ar-AE': 'غدًا' },
  'This week': { 'pt-BR': 'Esta semana', 'ko-KR': '이번 주', 'ar-AE': 'هذا الأسبوع' },
  'This month': { 'pt-BR': 'Este mês', 'ko-KR': '이번 달', 'ar-AE': 'هذا الشهر' },
  'This year': { 'pt-BR': 'Este ano', 'ko-KR': '올해', 'ar-AE': 'هذا العام' },
};

// 合并词典
const ALL_TRANSLATIONS = { ...MAIN_DICT, ...SUPPLEMENT };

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
const statsPath = path.join(EVIDENCE_DIR, 'r15-p1-05-supplement-stats.json');
fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2));
console.log(`\n统计保存: ${statsPath}`);

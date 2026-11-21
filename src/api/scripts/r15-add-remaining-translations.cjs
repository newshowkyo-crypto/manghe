#!/usr/bin/env node
/**
 * 添加剩余翻译条目到词典
 */

const fs = require('fs');
const path = require('path');

const DICT_PATH = path.resolve(__dirname, 'r15-i18n-dictionary.cjs');

// 剩余 249 个未翻译条目的翻译
const REMAINING = {
  // 长文本和条款
  'After submission, your request enters manual review. Records may be retained for {days} days, or longer where required for orders, after-sales, chargebacks, or legal obligations.': {
    'pt-BR': 'Após o envio, sua solicitação entra em revisão manual. Os registros podem ser retidos por {days} dias, ou mais tempo quando necessário para pedidos, pós-vendas, estornos ou obrigações legais.',
    'ko-KR': '제출 후 요청은 수동 검토를 거칩니다. 기록은 {days}일 동안 보관될 수 있으며, 주문, 애프터서비스, 차지백 또는 법적 의무를 위해 더 오래 보관될 수 있습니다.',
    'ar-AE': 'بعد التقديم، يدخل طلبك في مراجعة يدوية. قد يتم الاحتفاظ بالسجلات لمدة {days} يومًا، أو لفترة أطول عند الحاجة للطلبات أو ما بعد البيع أو المطالبات أو الالتزامات القانونية.'
  },
  'Submit an account deletion request? You can cancel it before processing. Estimated retention period: {days} days.': {
    'pt-BR': 'Enviar solicitação de exclusão de conta? Você pode cancelá-la antes do processamento. Período estimado de retenção: {days} dias.',
    'ko-KR': '계정 삭제 요청을 제출하시겠습니까? 처리 전에 취소할 수 있습니다. 예상 보관 기간: {days}일.',
    'ar-AE': 'تقديم طلب حذف الحساب؟ يمكنك إلغاؤه قبل المعالجة. فترة الاحتفاظ التقديرية: {days} يومًا.'
  },
  'Room name and description must follow platform rules. No politically sensitive, obscene or trading-related content, and no promotion unrelated to the platform.': {
    'pt-BR': 'O nome e a descrição da sala devem seguir as regras da plataforma. Sem conteúdo politicamente sensível, obsceno ou relacionado a negociações, e sem promoção não relacionada à plataforma.',
    'ko-KR': '방 이름과 설명은 플랫폼 규칙을 따라야 합니다. 정치적으로 민감한 내용, 음란물, 거래 관련 내용 및 플랫폼과 관련 없는 홍보는 금지됩니다.',
    'ar-AE': 'يجب أن يتبع اسم الغرفة ووصفها قواعد المنصة. لا محتوى سياسي حساس أو فاحش أو متعلق بالتجارة، ولا ترويج غير مرتبط بالمنصة.'
  },
  'Note: Once transferred successfully, no refund is allowed. Please proceed with caution.': {
    'pt-BR': 'Observação: Após a transferência bem-sucedida, nenhum reembolso é permitido. Prossiga com cautela.',
    'ko-KR': '참고: 이체가 성공하면 환불이 허용되지 않습니다. 신중하게 진행하십시오.',
    'ar-AE': 'ملاحظة: بمجرد التحويل بنجاح، لا يُسمح باسترداد الأموال. يرجى المتابعة بحذر.'
  },
  'Go to "Me - Balance - Top up", select an amount and payment method, and complete the payment.': {
    'pt-BR': 'Vá para "Eu - Saldo - Recarregar", selecione um valor e método de pagamento e conclua o pagamento.',
    'ko-KR': '"나 - 잔액 - 충전"으로 이동하여 금액과 결제 방법을 선택하고 결제를 완료하세요.',
    'ar-AE': 'انتقل إلى "حسابي - الرصيد - شحن"، حدد مبلغًا وطريقة دفع وأكمل الدفع.'
  },
  'Go to "Me - Balance - Withdraw", enter the amount and account, and submit. It takes 1-3 business days.': {
    'pt-BR': 'Vá para "Eu - Saldo - Sacar", insira o valor e a conta e envie. Leva de 1 a 3 dias úteis.',
    'ko-KR': '"나 - 잔액 - 출금"으로 이동하여 금액과 계좌를 입력하고 제출하세요. 1-3 영업일이 소요됩니다.',
    'ar-AE': 'انتقل إلى "حسابي - الرصيد - سحب"، أدخل المبلغ والحساب وأرسل. يستغرق 1-3 أيام عمل.'
  },
  'Go to "Me - Account Security - Identity Verification", fill in your real name, ID number and phone, and submit for review.': {
    'pt-BR': 'Vá para "Eu - Segurança da Conta - Verificação de Identidade", preencha seu nome real, número de identificação e telefone e envie para revisão.',
    'ko-KR': '"나 - 계정 보안 - 신원 확인"으로 이동하여 실명, 신분증 번호 및 전화번호를 입력하고 검토를 위해 제출하세요.',
    'ar-AE': 'انتقل إلى "حسابي - أمان الحساب - التحقق من الهوية"، املأ اسمك الحقيقي ورقم الهوية والهاتف وأرسل للمراجعة.'
  },
  'Go to "Me - Shipping Address", tap the edit button on the address, make changes and save.': {
    'pt-BR': 'Vá para "Eu - Endereço de Entrega", toque no botão de edição no endereço, faça alterações e salve.',
    'ko-KR': '"나 - 배송 주소"로 이동하여 주소의 편집 버튼을 누르고 변경 사항을 저장하세요.',
    'ar-AE': 'انتقل إلى "حسابي - عنوان الشحن"، اضغط على زر التحرير في العنوان وقم بإجراء التغييرات واحفظ.'
  },
  'After a successful exchange, items ship within 48 hours. Track your shipment under "Receipt details".': {
    'pt-BR': 'Após uma troca bem-sucedida, os itens são enviados em até 48 horas. Acompanhe sua remessa em "Detalhes do Recibo".',
    'ko-KR': '교환 성공 후 48시간 이내에 상품이 발송됩니다. "수령 세부사항"에서 배송을 추적하세요.',
    'ar-AE': 'بعد التبادل الناجح، يتم شحن العناصر خلال 48 ساعة. تتبع شحنتك ضمن "تفاصيل الإيصال".'
  },
  'You can reach us via online chat, phone, or WeChat. Service hours are daily 9:00-22:00.': {
    'pt-BR': 'Você pode nos contatar via chat online, telefone ou WeChat. Horário de atendimento: diariamente das 9:00 às 22:00.',
    'ko-KR': '온라인 채팅, 전화 또는 WeChat으로 문의하실 수 있습니다. 서비스 시간: 매일 9:00-22:00.',
    'ar-AE': 'يمكنك الوصول إلينا عبر الدردشة عبر الإنترنت أو الهاتف أو WeChat. ساعات الخدمة: يوميًا من 9:00 إلى 22:00.'
  },

  // 葡萄牙语条目（需要翻译到其他语言）
  'Por favor, insira o valor do saque': {
    'pt-BR': 'Por favor, insira o valor do saque',
    'ko-KR': '출금 금액을 입력하세요',
    'ar-AE': 'يرجى إدخال مبلغ السحب'
  },
  'Regras da Atividade': {
    'pt-BR': 'Regras da Atividade',
    'ko-KR': '활동 규칙',
    'ar-AE': 'قواعد النشاط'
  },
  'Tentar novamente': {
    'pt-BR': 'Tentar novamente',
    'ko-KR': '다시 시도',
    'ar-AE': 'حاول مرة أخرى'
  },
  'Detalhes do produto': {
    'pt-BR': 'Detalhes do produto',
    'ko-KR': '제품 세부사항',
    'ar-AE': 'تفاصيل المنتج'
  },
  'Convidar amigos': {
    'pt-BR': 'Convidar amigos',
    'ko-KR': '친구 초대',
    'ar-AE': 'دعوة الأصدقاء'
  },
  'Limitado semanal': {
    'pt-BR': 'Limitado semanal',
    'ko-KR': '주간 한정',
    'ar-AE': 'محدود أسبوعيًا'
  },
  'Tenho pelo menos {min_age} anos e confirmo para continuar': {
    'pt-BR': 'Tenho pelo menos {min_age} anos e confirmo para continuar',
    'ko-KR': '최소 {min_age}세 이상이며 계속 진행을 확인합니다',
    'ar-AE': 'عمري {min_age} سنة على الأقل وأؤكد الاستمرار'
  },
  'Notas de compra': {
    'pt-BR': 'Notas de compra',
    'ko-KR': '구매 노트',
    'ar-AE': 'ملاحظات الشراء'
  },
  'Confirme que recebeu os produtos?': {
    'pt-BR': 'Confirme que recebeu os produtos?',
    'ko-KR': '제품을 받았는지 확인하세요?',
    'ar-AE': 'تأكيد استلام المنتجات؟'
  },
  'Estoque: {current}/{total}': {
    'pt-BR': 'Estoque: {current}/{total}',
    'ko-KR': '재고: {current}/{total}',
    'ar-AE': 'المخزون: {current}/{total}'
  },
  'Estoque: {count}': {
    'pt-BR': 'Estoque: {count}',
    'ko-KR': '재고: {count}',
    'ar-AE': 'المخزون: {count}'
  },
  'Por favor, insira o nome da sala': {
    'pt-BR': 'Por favor, insira o nome da sala',
    'ko-KR': '방 이름을 입력하세요',
    'ar-AE': 'يرجى إدخال اسم الغرفة'
  },
  'Detalhes do motivo': {
    'pt-BR': 'Detalhes do motivo',
    'ko-KR': '사유 세부사항',
    'ar-AE': 'تفاصيل السبب'
  },
  'Valor personalizado': {
    'pt-BR': 'Valor personalizado',
    'ko-KR': '사용자 지정 금액',
    'ar-AE': 'مبلغ مخصص'
  },
  '{count} pessoas': {
    'pt-BR': '{count} pessoas',
    'ko-KR': '{count}명',
    'ar-AE': '{count} أشخاص'
  },
  'Por favor, descreva seu problema': {
    'pt-BR': 'Por favor, descreva seu problema',
    'ko-KR': '문제를 설명해 주세요',
    'ar-AE': 'يرجى وصف مشكلتك'
  },
  'Suporte online': {
    'pt-BR': 'Suporte online',
    'ko-KR': '온라인 지원',
    'ar-AE': 'الدعم عبر الإنترنت'
  },
  'Insira seu nome real': {
    'pt-BR': 'Insira seu nome real',
    'ko-KR': '실명을 입력하세요',
    'ar-AE': 'أدخل اسمك الحقيقي'
  },
  'Por favor, insira seu nome real': {
    'pt-BR': 'Por favor, insira seu nome real',
    'ko-KR': '실명을 입력하세요',
    'ar-AE': 'يرجى إدخال اسمك الحقيقي'
  },
  'Valor da recarga': {
    'pt-BR': 'Valor da recarga',
    'ko-KR': '충전 금액',
    'ar-AE': 'مبلغ الشحن'
  },
  'Recarga bem-sucedida': {
    'pt-BR': 'Recarga bem-sucedida',
    'ko-KR': '충전 성공',
    'ar-AE': 'تم الشحن بنجاح'
  },
  'Insira o valor do saque': {
    'pt-BR': 'Insira o valor do saque',
    'ko-KR': '출금 금액을 입력하세요',
    'ar-AE': 'أدخل مبلغ السحب'
  },
  'Detalhes do Acordo': {
    'pt-BR': 'Detalhes do Acordo',
    'ko-KR': '계약 세부사항',
    'ar-AE': 'تفاصيل الاتفاقية'
  },
  'Atualizado: {date}': {
    'pt-BR': 'Atualizado: {date}',
    'ko-KR': '업데이트: {date}',
    'ar-AE': 'محدث: {date}'
  },
  'Convidar Amigos': {
    'pt-BR': 'Convidar Amigos',
    'ko-KR': '친구 초대',
    'ar-AE': 'دعوة الأصدقاء'
  },
  'Detalhes do Produto': {
    'pt-BR': 'Detalhes do Produto',
    'ko-KR': '제품 세부사항',
    'ar-AE': 'تفاصيل المنتج'
  },
  'Caixa de Saque V6max': {
    'pt-BR': 'Caixa de Saque V6max',
    'ko-KR': 'V6max 출금 박스',
    'ar-AE': 'صندوق السحب V6max'
  },
  'Baixando {progress}%': {
    'pt-BR': 'Baixando {progress}%',
    'ko-KR': '다운로드 중 {progress}%',
    'ar-AE': 'جارٍ التنزيل {progress}%'
  },
  'Detalhes da sala': {
    'pt-BR': 'Detalhes da sala',
    'ko-KR': '방 세부사항',
    'ar-AE': 'تفاصيل الغرفة'
  },
  'Detalhes do pedido': {
    'pt-BR': 'Detalhes do pedido',
    'ko-KR': '주문 세부사항',
    'ar-AE': 'تفاصيل الطلب'
  },
  'Todas as caixas': {
    'pt-BR': 'Todas as caixas',
    'ko-KR': '모든 박스',
    'ar-AE': 'جميع الصناديق'
  },
  'Escalada da torre': {
    'pt-BR': 'Escalada da torre',
    'ko-KR': '타워 등반',
    'ar-AE': 'تسلق البرج'
  },
  'Detalhes da escalada da torre': {
    'pt-BR': 'Detalhes da escalada da torre',
    'ko-KR': '타워 등반 세부사항',
    'ar-AE': 'تفاصيل تسلق البرج'
  },
  'Snapshot de probabilidade: {version}': {
    'pt-BR': 'Snapshot de probabilidade: {version}',
    'ko-KR': '확률 스냅샷: {version}',
    'ar-AE': 'لقطة الاحتمالات: {version}'
  },
  'Cadastro da conta': {
    'pt-BR': 'Cadastro da conta',
    'ko-KR': '계정 등록',
    'ar-AE': 'تسجيل الحساب'
  },
  'Continuar com Google': {
    'pt-BR': 'Continuar com Google',
    'ko-KR': 'Google로 계속',
    'ar-AE': 'المتابعة باستخدام Google'
  },
  'Login com um toque': {
    'pt-BR': 'Login com um toque',
    'ko-KR': '원터치 로그인',
    'ar-AE': 'تسجيل الدخول بلمسة واحدة'
  },
  'Login com WeChat': {
    'pt-BR': 'Login com WeChat',
    'ko-KR': 'WeChat로 로그인',
    'ar-AE': 'تسجيل الدخول باستخدام WeChat'
  },
  'Digite um apelido': {
    'pt-BR': 'Digite um apelido',
    'ko-KR': '별명을 입력하세요',
    'ar-AE': 'أدخل لقبًا'
  },
  'Por favor, aguarde a contagem regressiva': {
    'pt-BR': 'Por favor, aguarde a contagem regressiva',
    'ko-KR': '카운트다운을 기다려 주세요',
    'ar-AE': 'يرجى انتظار العد التنازلي'
  },
  'Por favor, escolha um cupom': {
    'pt-BR': 'Por favor, escolha um cupom',
    'ko-KR': '쿠폰을 선택하세요',
    'ar-AE': 'يرجى اختيار قسيمة'
  },
  'Gaste {amount} para usar': {
    'pt-BR': 'Gaste {amount} para usar',
    'ko-KR': '사용하려면 {amount}을 지출하세요',
    'ar-AE': 'أنفق {amount} للاستخدام'
  },
  'Atualizar status': {
    'pt-BR': 'Atualizar status',
    'ko-KR': '상태 업데이트',
    'ar-AE': 'تحديث الحالة'
  },
  'Idioma alterado': {
    'pt-BR': 'Idioma alterado',
    'ko-KR': '언어 변경됨',
    'ar-AE': 'تم تغيير اللغة'
  },
  'Marketing por SMS': {
    'pt-BR': 'Marketing por SMS',
    'ko-KR': 'SMS 마케팅',
    'ar-AE': 'التسويق عبر SMS'
  },
  '{count} item(ns)': {
    'pt-BR': '{count} item(ns)',
    'ko-KR': '{count}개 항목',
    'ar-AE': '{count} عنصر'
  },
  '(incl. frete {amount})': {
    'pt-BR': '(incl. frete {amount})',
    'ko-KR': '(배송비 {amount} 포함)',
    'ar-AE': '(شامل الشحن {amount})'
  },
  'Continuar comprando': {
    'pt-BR': 'Continuar comprando',
    'ko-KR': '계속 쇼핑하기',
    'ar-AE': 'مواصلة التسوق'
  },
  'Ver rastreamento': {
    'pt-BR': 'Ver rastreamento',
    'ko-KR': '추적 보기',
    'ar-AE': 'عرض التتبع'
  },
  '{value} de honra': {
    'pt-BR': '{value} de honra',
    'ko-KR': '{value} 명예',
    'ar-AE': '{value} شرف'
  },
  'DD dias HH:mm:ss': {
    'pt-BR': 'DD dias HH:mm:ss',
    'ko-KR': 'DD일 HH:mm:ss',
    'ar-AE': 'DD يوم HH:mm:ss'
  },
  'Gaste {full}, economize {price}': {
    'pt-BR': 'Gaste {full}, economize {price}',
    'ko-KR': '{full}을 지출하고 {price}을 절약하세요',
    'ar-AE': 'أنفق {full}، ووفر {price}'
  },
  'Pagar {coins} Moedas': {
    'pt-BR': 'Pagar {coins} Moedas',
    'ko-KR': '{coins} 코인으로 결제',
    'ar-AE': 'ادفع {coins} عملات'
  },
  'Progresso ({percent}%)': {
    'pt-BR': 'Progresso ({percent}%)',
    'ko-KR': '진행률 ({percent}%)',
    'ar-AE': 'التقدم ({percent}%)'
  },
  'Valor: {amount} Moedas': {
    'pt-BR': 'Valor: {amount} Moedas',
    'ko-KR': '금액: {amount} 코인',
    'ar-AE': 'القيمة: {amount} عملات'
  },
  'Total: {amount} Moedas': {
    'pt-BR': 'Total: {amount} Moedas',
    'ko-KR': '합계: {amount} 코인',
    'ar-AE': 'الإجمالي: {amount} عملات'
  },
  'Resgatado, cupom emitido': {
    'pt-BR': 'Resgatado, cupom emitido',
    'ko-KR': '사용됨, 쿠폰 발행됨',
    'ar-AE': 'تم الاسترداد، تم إصدار القسيمة'
  },
  'Salas de bem-estar': {
    'pt-BR': 'Salas de bem-estar',
    'ko-KR': '복지 룸',
    'ar-AE': 'غرف الرفاهية'
  },
  '{count} participantes': {
    'pt-BR': '{count} participantes',
    'ko-KR': '{count}명 참가자',
    'ar-AE': '{count} مشارك'
  },
  '{count} vencedor(es)': {
    'pt-BR': '{count} vencedor(es)',
    'ko-KR': '{count}명 승자',
    'ar-AE': '{count} فائز'
  },
  'Regras da atividade': {
    'pt-BR': 'Regras da atividade',
    'ko-KR': '활동 규칙',
    'ar-AE': 'قواعد النشاط'
  },
  'Inserir criador': {
    'pt-BR': 'Inserir criador',
    'ko-KR': '크리에이터 입력',
    'ar-AE': 'أدخل المنشئ'
  },
  'Solicitar retirada': {
    'pt-BR': 'Solicitar retirada',
    'ko-KR': '출금 요청',
    'ar-AE': 'طلب سحب'
  },
  '{count} selecionado(s)': {
    'pt-BR': '{count} selecionado(s)',
    'ko-KR': '{count}개 선택됨',
    'ar-AE': '{count} محدد'
  },
  'Total de frete': {
    'pt-BR': 'Total de frete',
    'ko-KR': '총 배송비',
    'ar-AE': 'إجمالي الشحن'
  },
  'Mover para fora do cofre': {
    'pt-BR': 'Mover para fora do cofre',
    'ko-KR': '금고에서 꺼내기',
    'ar-AE': 'النقل من الخزانة'
  },
  'Compartilhar interesses': {
    'pt-BR': 'Compartilhar interesses',
    'ko-KR': '관심 공유',
    'ar-AE': 'مشاركة الاهتمامات'
  },
  'Mover para fora do cofre?': {
    'pt-BR': 'Mover para fora do cofre?',
    'ko-KR': '금고에서 꺼내시겠습니까?',
    'ar-AE': 'النقل من الخزانة؟'
  },
  'Hash do snapshot de probabilidade': {
    'pt-BR': 'Hash do snapshot de probabilidade',
    'ko-KR': '확률 스냅샷 해시',
    'ar-AE': 'تجزئة لقطة الاحتمالات'
  },
  'Item convertido em uma caixa misteriosa. Ver em Caixas.': {
    'pt-BR': 'Item convertido em uma caixa misteriosa. Ver em Caixas.',
    'ko-KR': '아이템이 블라인드 박스로 변환되었습니다. 박스에서 확인하세요.',
    'ar-AE': 'تم تحويل العنصر إلى صندوق أعمى. راجع في الصناديق.'
  },
  'Rua, apt, etc.': {
    'pt-BR': 'Rua, apt, etc.',
    'ko-KR': '거리, 아파트 등',
    'ar-AE': 'الشارع، الشقة، إلخ'
  },
  'Por favor, insira seu nome completo': {
    'pt-BR': 'Por favor, insira seu nome completo',
    'ko-KR': '전체 이름을 입력하세요',
    'ar-AE': 'يرجى إدخال اسمك الكامل'
  },
  'Por favor, insira a cidade': {
    'pt-BR': 'Por favor, insira a cidade',
    'ko-KR': '도시를 입력하세요',
    'ar-AE': 'يرجى إدخال المدينة'
  },
  'Acordo de Recarga': {
    'pt-BR': 'Acordo de Recarga',
    'ko-KR': '충전 계약',
    'ar-AE': 'اتفاقية الشحن'
  },
  'Por favor, insira um valor personalizado': {
    'pt-BR': 'Por favor, insira um valor personalizado',
    'ko-KR': '사용자 지정 금액을 입력하세요',
    'ar-AE': 'يرجى إدخال مبلغ مخصص'
  },
  'O valor da recarga deve ser pelo menos {amount}': {
    'pt-BR': 'O valor da recarga deve ser pelo menos {amount}',
    'ko-KR': '충전 금액은 {amount} 이상이어야 합니다',
    'ar-AE': 'يجب أن يكون مبلغ الشحن {amount} على الأقل'
  },
  'Recebido por mim': {
    'pt-BR': 'Recebido por mim',
    'ko-KR': '내가 받음',
    'ar-AE': 'استلمته'
  },
  'Valor: {amount}': {
    'pt-BR': 'Valor: {amount}',
    'ko-KR': '금액: {amount}',
    'ar-AE': 'القيمة: {amount}'
  },
  'Revisado em: {time}': {
    'pt-BR': 'Revisado em: {time}',
    'ko-KR': '검토 시간: {time}',
    'ar-AE': 'تمت المراجعة: {time}'
  },
  '(inclui frete: {amount})': {
    'pt-BR': '(inclui frete: {amount})',
    'ko-KR': '(배송비 포함: {amount})',
    'ar-AE': '(شامل الشحن: {amount})'
  },
  '{discount} de desconto': {
    'pt-BR': '{discount} de desconto',
    'ko-KR': '{discount} 할인',
    'ar-AE': 'خصم {discount}'
  },
  'Apenas caixa misteriosa': {
    'pt-BR': 'Apenas caixa misteriosa',
    'ko-KR': '블라인드 박스만',
    'ar-AE': 'صندوق أعمى فقط'
  },
  'Copiar link de compartilhamento': {
    'pt-BR': 'Copiar link de compartilhamento',
    'ko-KR': '공유 링크 복사',
    'ar-AE': 'نسخ رابط المشاركة'
  },
  'Insira seu nome': {
    'pt-BR': 'Insira seu nome',
    'ko-KR': '이름을 입력하세요',
    'ar-AE': 'أدخل اسمك'
  },
  'Por favor, insira seu nome': {
    'pt-BR': 'Por favor, insira seu nome',
    'ko-KR': '이름을 입력하세요',
    'ar-AE': 'يرجى إدخال اسمك'
  },
  'Detalhes do membro': {
    'pt-BR': 'Detalhes do membro',
    'ko-KR': '회원 세부사항',
    'ar-AE': 'تفاصيل العضو'
  },
  '{received}/{total} resgatado(s)': {
    'pt-BR': '{received}/{total} resgatado(s)',
    'ko-KR': '{received}/{total} 사용됨',
    'ar-AE': '{received}/{total} مسترد'
  },
  'Compartilhar com amigos': {
    'pt-BR': 'Compartilhar com amigos',
    'ko-KR': '친구와 공유',
    'ar-AE': 'مشاركة مع الأصدقاء'
  },
  'Pacote da sorte · {received}/{total}': {
    'pt-BR': 'Pacote da sorte · {received}/{total}',
    'ko-KR': '럭키 패키지 · {received}/{total}',
    'ar-AE': 'حزمة الحظ · {received}/{total}'
  },
  'Check-in feito hoje': {
    'pt-BR': 'Check-in feito hoje',
    'ko-KR': '오늘 체크인 완료',
    'ar-AE': 'تم تسجيل الوصول اليوم'
  },
  'Fazendo check-in, por favor aguarde...': {
    'pt-BR': 'Fazendo check-in, por favor aguarde...',
    'ko-KR': '체크인 중입니다. 잠시만 기다려주세요...',
    'ar-AE': 'جارٍ تسجيل الوصول، يرجى الانتظار...'
  },
  'Check-in bem-sucedido': {
    'pt-BR': 'Check-in bem-sucedido',
    'ko-KR': '체크인 성공',
    'ar-AE': 'تم تسجيل الوصول بنجاح'
  },
  'Recebido: {time}': {
    'pt-BR': 'Recebido: {time}',
    'ko-KR': '수령: {time}',
    'ar-AE': 'تم الاستلام: {time}'
  },
  'Atendimento ao cliente': {
    'pt-BR': 'Atendimento ao cliente',
    'ko-KR': '고객 서비스',
    'ar-AE': 'خدمة العملاء'
  },
  'Compre 1 Ganhe 1 {price}': {
    'pt-BR': 'Compre 1 Ganhe 1 {price}',
    'ko-KR': '1개 구매 1개 증정 {price}',
    'ar-AE': 'اشترِ 1 واحصل على 1 {price}'
  },
  'Hoje apenas {price}': {
    'pt-BR': 'Hoje apenas {price}',
    'ko-KR': '오늘만 {price}',
    'ar-AE': 'اليوم فقط {price}'
  },
  'Ver Probabilidade': {
    'pt-BR': 'Ver Probabilidade',
    'ko-KR': '확률 보기',
    'ar-AE': 'عرض الاحتمالات'
  },
  'Estoque e Status': {
    'pt-BR': 'Estoque e Status',
    'ko-KR': '재고 및 상태',
    'ar-AE': 'المخزون والحالة'
  },
  'Snapshot de Probabilidade': {
    'pt-BR': 'Snapshot de Probabilidade',
    'ko-KR': '확률 스냅샷',
    'ar-AE': 'لقطة الاحتمالات'
  },
  'Sem snapshot de probabilidade': {
    'pt-BR': 'Sem snapshot de probabilidade',
    'ko-KR': '확률 스냅샷 없음',
    'ar-AE': 'لا توجد لقطة احتمالات'
  },
  'Estoque insuficiente': {
    'pt-BR': 'Estoque insuficiente',
    'ko-KR': '재고 부족',
    'ar-AE': 'مخزون غير كافٍ'
  },
  'Pedido realizado': {
    'pt-BR': 'Pedido realizado',
    'ko-KR': '주문 완료',
    'ar-AE': 'تم تقديم الطلب'
  },
  '{user} sorteou "{odds}" {goods}': {
    'pt-BR': '{user} sorteou "{odds}" {goods}',
    'ko-KR': '{user}님이 "{odds}" {goods}을 뽑았습니다',
    'ar-AE': '{user} سحب "{odds}" {goods}'
  },
  'Pedido {order_no}': {
    'pt-BR': 'Pedido {order_no}',
    'ko-KR': '주문 {order_no}',
    'ar-AE': 'الطلب {order_no}'
  },
  'Resposta da plataforma:': {
    'pt-BR': 'Resposta da plataforma:',
    'ko-KR': '플랫폼 응답:',
    'ar-AE': 'رد المنصة:'
  },
  'Selecionar um pedido': {
    'pt-BR': 'Selecionar um pedido',
    'ko-KR': '주문 선택',
    'ar-AE': 'اختر طلبًا'
  },
  'Inserir valor do reembolso': {
    'pt-BR': 'Inserir valor do reembolso',
    'ko-KR': '환불 금액 입력',
    'ar-AE': 'أدخل مبلغ الاسترداد'
  },
  'Descrever o problema': {
    'pt-BR': 'Descrever o problema',
    'ko-KR': '문제 설명',
    'ar-AE': 'وصف المشكلة'
  },
  'Por favor, escolha um tipo': {
    'pt-BR': 'Por favor, escolha um tipo',
    'ko-KR': '유형을 선택하세요',
    'ar-AE': 'يرجى اختيار نوع'
  },
  'Por favor, insira um motivo': {
    'pt-BR': 'Por favor, insira um motivo',
    'ko-KR': '사유를 입력하세요',
    'ar-AE': 'يرجى إدخال سبب'
  },
  'Selecionar pedido {category}': {
    'pt-BR': 'Selecionar pedido {category}',
    'ko-KR': '{category} 주문 선택',
    'ar-AE': 'اختر طلب {category}'
  },
  'Por favor, insira o valor do reembolso': {
    'pt-BR': 'Por favor, insira o valor do reembolso',
    'ko-KR': '환불 금액을 입력하세요',
    'ar-AE': 'يرجى إدخال مبلغ الاسترداد'
  },
  'O reembolso de {amount} foi devolvido': {
    'pt-BR': 'O reembolso de {amount} foi devolvido',
    'ko-KR': '{amount} 환불이 반환되었습니다',
    'ar-AE': 'تم إرجاع مبلغ الاسترداد {amount}'
  },
  'Inserir uma mensagem...': {
    'pt-BR': 'Inserir uma mensagem...',
    'ko-KR': '메시지 입력...',
    'ar-AE': 'أدخل رسالة...'
  },
  'Pedidos de caixa misteriosa': {
    'pt-BR': 'Pedidos de caixa misteriosa',
    'ko-KR': '블라인드 박스 주문',
    'ar-AE': 'طلبات الصندوق الأعمى'
  },
  'Precisa de suporte?': {
    'pt-BR': 'Precisa de suporte?',
    'ko-KR': '지원이 필요하십니까?',
    'ar-AE': 'هل تحتاج إلى دعم؟'
  },
  'Inserir apelido': {
    'pt-BR': 'Inserir apelido',
    'ko-KR': '별명 입력',
    'ar-AE': 'أدخل اللقب'
  },
  'Enviando imagem...': {
    'pt-BR': 'Enviando imagem...',
    'ko-KR': '이미지 전송 중...',
    'ar-AE': 'جارٍ إرسال الصورة...'
  },
  'Erro de status, por favor entre em contato com o suporte': {
    'pt-BR': 'Erro de status, por favor entre em contato com o suporte',
    'ko-KR': '상태 오류, 지원팀에 문의하세요',
    'ar-AE': 'خطأ في الحالة، يرجى الاتصال بالدعم'
  },
  'Sorteando, por favor aguarde...': {
    'pt-BR': 'Sorteando, por favor aguarde...',
    'ko-KR': '추첨 중입니다. 잠시만 기다려주세요...',
    'ar-AE': 'جارٍ السحب، يرجى الانتظار...'
  },
  'Saiu para entrega': {
    'pt-BR': 'Saiu para entrega',
    'ko-KR': '배송 출발',
    'ar-AE': 'انطلق للتسليم'
  },
  'Precisa de ajuda? Toque aqui para solicitar': {
    'pt-BR': 'Precisa de ajuda? Toque aqui para solicitar',
    'ko-KR': '도움이 필요하십니까? 여기를 눌러 요청하세요',
    'ar-AE': 'هل تحتاج إلى مساعدة؟ اضغط هنا للطلب'
  },
  'Detalhes do Pedido': {
    'pt-BR': 'Detalhes do Pedido',
    'ko-KR': '주문 세부사항',
    'ar-AE': 'تفاصيل الطلب'
  },
  'Caixa Misteriosa Heartbeat': {
    'pt-BR': 'Caixa Misteriosa Heartbeat',
    'ko-KR': '하트비트 블라인드 박스',
    'ar-AE': 'صندوق أعمى Heartbeat'
  },
  'Clique em ordem': {
    'pt-BR': 'Clique em ordem',
    'ko-KR': '순서대로 클릭',
    'ar-AE': 'انقر بالترتيب'
  },
  'Caixa {current}/{total}': {
    'pt-BR': 'Caixa {current}/{total}',
    'ko-KR': '박스 {current}/{total}',
    'ar-AE': 'صندوق {current}/{total}'
  },
  '{count} na fila': {
    'pt-BR': '{count} na fila',
    'ko-KR': '대기열 {count}명',
    'ar-AE': '{count} في الطابور'
  },
  ', por favor aguarde': {
    'pt-BR': ', por favor aguarde',
    'ko-KR': ', 잠시만 기다려주세요',
    'ar-AE': '، يرجى الانتظار'
  },
  'Pausar contagem regressiva: ': {
    'pt-BR': 'Pausar contagem regressiva: ',
    'ko-KR': '카운트다운 일시 정지: ',
    'ar-AE': 'إيقاف العد التنازلي مؤقتًا: '
  },
  'Por favor, entre na fila primeiro': {
    'pt-BR': 'Por favor, entre na fila primeiro',
    'ko-KR': '먼저 대기열에 참여하세요',
    'ar-AE': 'يرجى الانضمام إلى الطابور أولاً'
  },
  'Ainda aguardando na fila': {
    'pt-BR': 'Ainda aguardando na fila',
    'ko-KR': '아직 대기열에서 기다리는 중',
    'ar-AE': 'لا يزال في انتظار الطابور'
  },
  'Caixa esgotada, por favor mude': {
    'pt-BR': 'Caixa esgotada, por favor mude',
    'ko-KR': '박스가 매진되었습니다. 변경하세요',
    'ar-AE': 'الصندوق نفد، يرجى التغيير'
  },
  'Criado: {time}': {
    'pt-BR': 'Criado: {time}',
    'ko-KR': '생성: {time}',
    'ar-AE': 'تم الإنشاء: {time}'
  },
  '{count} partidas vencidas': {
    'pt-BR': '{count} partidas vencidas',
    'ko-KR': '{count}경기 승리',
    'ar-AE': '{count} مباراة فائزة'
  },
  'Escolha um desejo': {
    'pt-BR': 'Escolha um desejo',
    'ko-KR': '소원 선택',
    'ar-AE': 'اختر أمنية'
  },
  'Desafiantes ({count})': {
    'pt-BR': 'Desafiantes ({count})',
    'ko-KR': '도전자 ({count})',
    'ar-AE': 'المتحدون ({count})'
  },
  'Ganhos do Senhor': {
    'pt-BR': 'Ganhos do Senhor',
    'ko-KR': '군주 수익',
    'ar-AE': 'أرباح السيد'
  },
  'Certificado do Senhor — sorteie para se tornar o senhor': {
    'pt-BR': 'Certificado do Senhor — sorteie para se tornar o senhor',
    'ko-KR': '군주 인증서 — 추첨하여 군주가 되세요',
    'ar-AE': 'شهادة السيد — اسحب لتصبح السيد'
  },
  'Progresso {current}/{total}': {
    'pt-BR': 'Progresso {current}/{total}',
    'ko-KR': '진행률 {current}/{total}',
    'ar-AE': 'التقدم {current}/{total}'
  },
  'Topado: {count}': {
    'pt-BR': 'Topado: {count}',
    'ko-KR': '달성: {count}',
    'ar-AE': 'القمة: {count}'
  },
  'Dinheiro garantido': {
    'pt-BR': 'Dinheiro garantido',
    'ko-KR': '보장된 돈',
    'ar-AE': 'أموال مضمونة'
  },
  'Compre {buy} ganhe {send}': {
    'pt-BR': 'Compre {buy} ganhe {send}',
    'ko-KR': '{buy} 구매 시 {send} 증정',
    'ar-AE': 'اشترِ {buy} واحصل على {send}'
  },
  'Gasto {amount}': {
    'pt-BR': 'Gasto {amount}',
    'ko-KR': '지출 {amount}',
    'ar-AE': 'المنفق {amount}'
  },
  'Gaste {amount} para reivindicar': {
    'pt-BR': 'Gaste {amount} para reivindicar',
    'ko-KR': '{amount}을 지출하여 청구하세요',
    'ar-AE': 'أنفق {amount} للمطالبة'
  },
  'Valor {amount}': {
    'pt-BR': 'Valor {amount}',
    'ko-KR': '금액 {amount}',
    'ar-AE': 'القيمة {amount}'
  },
  'cupom {discount}x': {
    'pt-BR': 'cupom {discount}x',
    'ko-KR': '쿠폰 {discount}x',
    'ar-AE': 'قسيمة {discount}x'
  },
  'Erro de sistema desconhecido, por favor entre em contato com o suporte': {
    'pt-BR': 'Erro de sistema desconhecido, por favor entre em contato com o suporte',
    'ko-KR': '알 수 없는 시스템 오류, 지원팀에 문의하세요',
    'ar-AE': 'خطأ نظام غير معروف، يرجى الاتصال بالدعم'
  },
  'Recurso de cupom em desenvolvimento': {
    'pt-BR': 'Recurso de cupom em desenvolvimento',
    'ko-KR': '쿠폰 기능 개발 중',
    'ar-AE': 'ميزة القسيمة قيد التطوير'
  },
  'Total de recargas': {
    'pt-BR': 'Total de recargas',
    'ko-KR': '총 충전 금액',
    'ar-AE': 'إجمالي الشحن'
  },
  'Todas as mensagens marcadas como lidas': {
    'pt-BR': 'Todas as mensagens marcadas como lidas',
    'ko-KR': '모든 메시지를 읽음으로 표시',
    'ar-AE': 'تم تحديد جميع الرسائل كمقروءة'
  },
  'Limpar mensagens': {
    'pt-BR': 'Limpar mensagens',
    'ko-KR': '메시지 지우기',
    'ar-AE': 'مسح الرسائل'
  },
  'Tem certeza de que deseja limpar todas as mensagens?': {
    'pt-BR': 'Tem certeza de que deseja limpar todas as mensagens?',
    'ko-KR': '모든 메시지를 지우시겠습니까?',
    'ar-AE': 'هل أنت متأكد من أنك تريد مسح جميع الرسائل؟'
  },
  'Suporte WeChat': {
    'pt-BR': 'Suporte WeChat',
    'ko-KR': 'WeChat 지원',
    'ar-AE': 'دعم WeChat'
  },
  'Escaneie para adicionar WeChat': {
    'pt-BR': 'Escaneie para adicionar WeChat',
    'ko-KR': 'WeChat을 추가하려면 스캔하세요',
    'ar-AE': 'امسح لإضافة WeChat'
  },
  'Conectando ao suporte online...': {
    'pt-BR': 'Conectando ao suporte online...',
    'ko-KR': '온라인 지원에 연결 중...',
    'ar-AE': 'جارٍ الاتصال بالدعم عبر الإنترنت...'
  },
  'Como verificar minha identidade?': {
    'pt-BR': 'Como verificar minha identidade?',
    'ko-KR': '신원을 어떻게 확인하나요?',
    'ar-AE': 'كيف أتحقق من هويتي؟'
  },
  'Cada pessoa pode verificar apenas uma vez, por favor preencha com cuidado': {
    'pt-BR': 'Cada pessoa pode verificar apenas uma vez, por favor preencha com cuidado',
    'ko-KR': '각 사람은 한 번만 확인할 수 있습니다. 신중하게 작성하세요',
    'ar-AE': 'يمكن لكل شخص التحقق مرة واحدة فقط، يرجى التعبئة بعناية'
  },
  'Detalhes do Recibo': {
    'pt-BR': 'Detalhes do Recibo',
    'ko-KR': '수령 세부사항',
    'ar-AE': 'تفاصيل الإيصال'
  },
  'Confirma que recebeu "{name}"?': {
    'pt-BR': 'Confirma que recebeu "{name}"?',
    'ko-KR': '"{name}"을 받았는지 확인하세요?',
    'ar-AE': 'تأكيد استلام "{name}"؟'
  },
  'Detalhes da recarga': {
    'pt-BR': 'Detalhes da recarga',
    'ko-KR': '충전 세부사항',
    'ar-AE': 'تفاصيل الشحن'
  },
  'Escaneie com {payment} para pagar': {
    'pt-BR': 'Escaneie com {payment} para pagar',
    'ko-KR': '{payment}로 스캔하여 결제하세요',
    'ar-AE': 'امسح باستخدام {payment} للدفع'
  },
  'Selecionar valor da recarga': {
    'pt-BR': 'Selecionar valor da recarga',
    'ko-KR': '충전 금액 선택',
    'ar-AE': 'اختر مبلغ الشحن'
  },
  'Inserir valor da recarga': {
    'pt-BR': 'Inserir valor da recarga',
    'ko-KR': '충전 금액 입력',
    'ar-AE': 'أدخل مبلغ الشحن'
  },
  'Valor creditado': {
    'pt-BR': 'Valor creditado',
    'ko-KR': '적립된 금액',
    'ar-AE': 'المبلغ المعتمد'
  },
  'Recomendado via WeChat': {
    'pt-BR': 'Recomendado via WeChat',
    'ko-KR': 'WeChat 추천',
    'ar-AE': 'موصى به عبر WeChat'
  },
  'Recomendado via Alipay': {
    'pt-BR': 'Recomendado via Alipay',
    'ko-KR': 'Alipay 추천',
    'ar-AE': 'موصى به عبر Alipay'
  },
  'Limite de saque': {
    'pt-BR': 'Limite de saque',
    'ko-KR': '출금 한도',
    'ar-AE': 'حد السحب'
  },
  'O valor do saque deve ser maior que 0': {
    'pt-BR': 'O valor do saque deve ser maior que 0',
    'ko-KR': '출금 금액은 0보다 커야 합니다',
    'ar-AE': 'يجب أن يكون مبلغ السحب أكبر من 0'
  },
  'Conta de saque': {
    'pt-BR': 'Conta de saque',
    'ko-KR': '출금 계좌',
    'ar-AE': 'حساب السحب'
  },
  'Por favor, insira a conta de saque': {
    'pt-BR': 'Por favor, insira a conta de saque',
    'ko-KR': '출금 계좌를 입력하세요',
    'ar-AE': 'يرجى إدخال حساب السحب'
  },
  'Limite de gatilho': {
    'pt-BR': 'Limite de gatilho',
    'ko-KR': '트리거 한도',
    'ar-AE': 'حد الزناد'
  },
  'Jogue Match Match para ter a chance de ganhar': {
    'pt-BR': 'Jogue Match Match para ter a chance de ganhar',
    'ko-KR': 'Match Match을 플레이하고 당첨 기회를 잡으세요',
    'ar-AE': 'العب Match Match للحصول على فرصة للفوز'
  },
  'Aguardando desafiante': {
    'pt-BR': 'Aguardando desafiante',
    'ko-KR': '도전자 대기 중',
    'ar-AE': 'في انتظار المتحدى'
  },
  'Pool acumulado': {
    'pt-BR': 'Pool acumulado',
    'ko-KR': '누적 풀',
    'ar-AE': 'التجمع المتراكم'
  },
  'Garantido {value}': {
    'pt-BR': 'Garantido {value}',
    'ko-KR': '보장 {value}',
    'ar-AE': 'مضمون {value}'
  },
  'Detalhes da Escalada da Torre': {
    'pt-BR': 'Detalhes da Escalada da Torre',
    'ko-KR': '타워 등반 세부사항',
    'ar-AE': 'تفاصيل تسلق البرج'
  },
  'Regras da Escalada da Torre': {
    'pt-BR': 'Regras da Escalada da Torre',
    'ko-KR': '타워 등반 규칙',
    'ar-AE': 'قواعد تسلق البرج'
  },
  'Desafio Progressivo': {
    'pt-BR': 'Desafio Progressivo',
    'ko-KR': '점진적 도전',
    'ar-AE': 'التحدي التدريجي'
  },
  'Contagem de Garantia:': {
    'pt-BR': 'Contagem de Garantia:',
    'ko-KR': '보장 수:',
    'ar-AE': 'عدد الضمانات:'
  },
  'Desafio Bem-sucedido': {
    'pt-BR': 'Desafio Bem-sucedido',
    'ko-KR': '도전 성공',
    'ar-AE': 'نجح التحدي'
  },
  'Contagem de Desafios': {
    'pt-BR': 'Contagem de Desafios',
    'ko-KR': '도전 수',
    'ar-AE': 'عدد التحديات'
  },
  'Aguardando Desafiante': {
    'pt-BR': 'Aguardando Desafiante',
    'ko-KR': '도전자 대기 중',
    'ar-AE': 'في انتظار المتحدى'
  },
  '{count} batalhas nesta arena': {
    'pt-BR': '{count} batalhas nesta arena',
    'ko-KR': '이 아레나에서 {count}번의 전투',
    'ar-AE': '{count} معارك في هذه الساحة'
  },
  'Arena de Desafio': {
    'pt-BR': 'Arena de Desafio',
    'ko-KR': '도전 아레나',
    'ar-AE': 'ساحة التحدي'
  },
  'Selecionado {count}': {
    'pt-BR': 'Selecionado {count}',
    'ko-KR': '선택됨 {count}',
    'ar-AE': 'محدد {count}'
  },
  'Criar Sala de Bem-Estar': {
    'pt-BR': 'Criar Sala de Bem-Estar',
    'ko-KR': '복지 룸 만들기',
    'ar-AE': 'إنشاء غرفة الرفاهية'
  },
  'Inserir nome da sala': {
    'pt-BR': 'Inserir nome da sala',
    'ko-KR': '방 이름 입력',
    'ar-AE': 'أدخل اسم الغرفة'
  },
  'Escreva algo sobre sua sala de bem-estar': {
    'pt-BR': 'Escreva algo sobre sua sala de bem-estar',
    'ko-KR': '복지 룸에 대해 무언가를 작성하세요',
    'ar-AE': 'اكتب شيئًا عن غرفة الرفاهية الخاصة بك'
  },
  'Detalhes da Sala de Bem-Estar': {
    'pt-BR': 'Detalhes da Sala de Bem-Estar',
    'ko-KR': '복지 룸 세부사항',
    'ar-AE': 'تفاصيل غرفة الرفاهية'
  },
  'Ingressou em {time}': {
    'pt-BR': 'Ingressou em {time}',
    'ko-KR': '{time}에 참여',
    'ar-AE': 'انضم في {time}'
  },
  'Faltam {count} pessoas': {
    'pt-BR': 'Faltam {count} pessoas',
    'ko-KR': '{count}명 부족',
    'ar-AE': 'ينقص {count} أشخاص'
  },
  'Detalhes do Pool de Bem-Estar': {
    'pt-BR': 'Detalhes do Pool de Bem-Estar',
    'ko-KR': '복지 풀 세부사항',
    'ar-AE': 'تفاصيل تجمع الرفاهية'
  },
  'Ingressaram {count} pessoas': {
    'pt-BR': 'Ingressaram {count} pessoas',
    'ko-KR': '{count}명 참여',
    'ar-AE': 'انضم {count} أشخاص'
  },
  'Tem certeza de que deseja ingressar em "{name}"?': {
    'pt-BR': 'Tem certeza de que deseja ingressar em "{name}"?',
    'ko-KR': '"{name}"에 참여하시겠습니까?',
    'ar-AE': 'هل أنت متأكد من رغبتك في الانضمام إلى "{name}"؟'
  },
  '{joined}/{max} pessoas': {
    'pt-BR': '{joined}/{max} pessoas',
    'ko-KR': '{joined}/{max}명',
    'ar-AE': '{joined}/{max} أشخاص'
  },
  'Pesquisar perguntas': {
    'pt-BR': 'Pesquisar perguntas',
    'ko-KR': '질문 검색',
    'ar-AE': 'البحث في الأسئلة'
  },
  'Tipo de Feedback': {
    'pt-BR': 'Tipo de Feedback',
    'ko-KR': '피드백 유형',
    'ar-AE': 'نوع التعليقات'
  },
  'Resposta Oficial: ': {
    'pt-BR': 'Resposta Oficial: ',
    'ko-KR': '공식 답변: ',
    'ar-AE': 'الإجابة الرسمية: '
  },
  'Atividade Encerrada': {
    'pt-BR': 'Atividade Encerrada',
    'ko-KR': '활동 종료',
    'ar-AE': 'انتهى النشاط'
  },
  '{d}d {h}h {m}m {s}s': {
    'pt-BR': '{d}d {h}h {m}m {s}s',
    'ko-KR': '{d}일 {h}시간 {m}분 {s}초',
    'ar-AE': '{d}يوم {h}ساعة {m}دقيقة {s}ثانية'
  },
  '{h}h {m}m {s}s': {
    'pt-BR': '{h}h {m}m {s}s',
    'ko-KR': '{h}시간 {m}분 {s}초',
    'ar-AE': '{h}ساعة {m}دقيقة {s}ثانية'
  },
  'Lista de Acordos': {
    'pt-BR': 'Lista de Acordos',
    'ko-KR': '계약 목록',
    'ar-AE': 'قائمة الاتفاقيات'
  },
  'Problemas de qualidade do produto': {
    'pt-BR': 'Problemas de qualidade do produto',
    'ko-KR': '제품 품질 문제',
    'ar-AE': 'مشاكل جودة المنتج'
  },
  'Entrega excede o tempo acordado': {
    'pt-BR': 'Entrega excede o tempo acordado',
    'ko-KR': '배송이 합의된 시간을 초과함',
    'ar-AE': 'التسليم يتجاوز الوقت المتفق عليه'
  },
  '3. Tempo de processamento': {
    'pt-BR': '3. Tempo de processamento',
    'ko-KR': '3. 처리 시간',
    'ar-AE': '3. وقت المعالجة'
  },
  'Recurso de suporte em desenvolvimento': {
    'pt-BR': 'Recurso de suporte em desenvolvimento',
    'ko-KR': '지원 기능 개발 중',
    'ar-AE': 'ميزة الدعم قيد التطوير'
  },
  'Problema de qualidade': {
    'pt-BR': 'Problema de qualidade',
    'ko-KR': '품질 문제',
    'ar-AE': 'مشكلة الجودة'
  },
  'Problema de entrega': {
    'pt-BR': 'Problema de entrega',
    'ko-KR': '배송 문제',
    'ar-AE': 'مشكلة التسليم'
  },
  'Descreva o problema em detalhes': {
    'pt-BR': 'Descreva o problema em detalhes',
    'ko-KR': '문제를 자세히 설명하세요',
    'ar-AE': 'صف المشكلة بالتفصيل'
  },
  'Por favor, descreva o problema': {
    'pt-BR': 'Por favor, descreva o problema',
    'ko-KR': '문제를 설명해 주세요',
    'ar-AE': 'يرجى وصف المشكلة'
  },
  'Ganhos totais': {
    'pt-BR': 'Ganhos totais',
    'ko-KR': '총 수익',
    'ar-AE': 'إجمالي الأرباح'
  },
  'Saque de Convite': {
    'pt-BR': 'Saque de Convite',
    'ko-KR': '초대 출금',
    'ar-AE': 'سحب الدعوة'
  },
  'Nome do titular da conta': {
    'pt-BR': 'Nome do titular da conta',
    'ko-KR': '계좌 소유자 이름',
    'ar-AE': 'اسم صاحب الحساب'
  },
  'Inserir nome do titular da conta': {
    'pt-BR': 'Inserir nome do titular da conta',
    'ko-KR': '계좌 소유자 이름 입력',
    'ar-AE': 'أدخل اسم صاحب الحساب'
  },
  'Por favor, insira o nome do titular da conta': {
    'pt-BR': 'Por favor, insira o nome do titular da conta',
    'ko-KR': '계좌 소유자 이름을 입력하세요',
    'ar-AE': 'يرجى إدخال اسم صاحب الحساب'
  },
  'Moedas da Sorte Atuais': {
    'pt-BR': 'Moedas da Sorte Atuais',
    'ko-KR': '현재 행운 코인',
    'ar-AE': 'العملات الحظ الحالية'
  },
  'Detalhes da Moeda da Sorte': {
    'pt-BR': 'Detalhes da Moeda da Sorte',
    'ko-KR': '행운 코인 세부사항',
    'ar-AE': 'تفاصيل العملة الحظ'
  },
  'Lista de pedidos em desenvolvimento': {
    'pt-BR': 'Lista de pedidos em desenvolvimento',
    'ko-KR': '주문 목록 개발 중',
    'ar-AE': 'قائمة الطلبات قيد التطوير'
  },
  'Quantidade do Produto': {
    'pt-BR': 'Quantidade do Produto',
    'ko-KR': '제품 수량',
    'ar-AE': 'كمية المنتج'
  },
  'Atendimento ao cliente em desenvolvimento': {
    'pt-BR': 'Atendimento ao cliente em desenvolvimento',
    'ko-KR': '고객 서비스 개발 중',
    'ar-AE': 'خدمة العملاء قيد التطوير'
  },
  'Adicionado ao carrinho': {
    'pt-BR': 'Adicionado ao carrinho',
    'ko-KR': '장바구니에 추가됨',
    'ar-AE': 'تمت الإضافة إلى السلة'
  },
  'Obrigado pela sua compra': {
    'pt-BR': 'Obrigado pela sua compra',
    'ko-KR': '구매해 주셔서 감사합니다',
    'ar-AE': 'شكرًا لك على شرائك'
  },
  'Pesquisar produtos': {
    'pt-BR': 'Pesquisar produtos',
    'ko-KR': '제품 검색',
    'ar-AE': 'البحث عن المنتجات'
  },
  'Recurso de check-in em desenvolvimento': {
    'pt-BR': 'Recurso de check-in em desenvolvimento',
    'ko-KR': '체크인 기능 개발 중',
    'ar-AE': 'ميزة تسجيل الوصول قيد التطوير'
  },
  'Recurso VIP em desenvolvimento': {
    'pt-BR': 'Recurso VIP em desenvolvimento',
    'ko-KR': 'VIP 기능 개발 중',
    'ar-AE': 'ميزة VIP قيد التطوير'
  },
  'Em Desenvolvimento': {
    'pt-BR': 'Em Desenvolvimento',
    'ko-KR': '개발 중',
    'ar-AE': 'قيد التطوير'
  },
  'Aguardando Recibo': {
    'pt-BR': 'Aguardando Recibo',
    'ko-KR': '수령 대기 중',
    'ar-AE': 'في انتظار الإيصال'
  },
  'Entrega Aplicada': {
    'pt-BR': 'Entrega Aplicada',
    'ko-KR': '배송 적용됨',
    'ar-AE': 'تم تطبيق التسليم'
  },
  'Recibo Confirmado': {
    'pt-BR': 'Recibo Confirmado',
    'ko-KR': '수령 확인됨',
    'ar-AE': 'تم تأكيد الإيصال'
  },
  'Movido para o Cofre': {
    'pt-BR': 'Movido para o Cofre',
    'ko-KR': '금고로 이동됨',
    'ar-AE': 'تم النقل إلى الخزانة'
  },
  'Movido para Fora do Cofre': {
    'pt-BR': 'Movido para Fora do Cofre',
    'ko-KR': '금고에서 이동됨',
    'ar-AE': 'تم النقل من الخزانة'
  },
  'Recurso de sala de bem-estar em desenvolvimento': {
    'pt-BR': 'Recurso de sala de bem-estar em desenvolvimento',
    'ko-KR': '복지 룸 기능 개발 중',
    'ar-AE': 'ميزة غرفة الرفاهية قيد التطوير'
  },
  'Valor do Saque': {
    'pt-BR': 'Valor do Saque',
    'ko-KR': '출금 금액',
    'ar-AE': 'مبلغ السحب'
  },
  'Solicitar Saque': {
    'pt-BR': 'Solicitar Saque',
    'ko-KR': '출금 요청',
    'ar-AE': 'طلب سحب'
  },
  'Saque da carteira': {
    'pt-BR': 'Saque da carteira',
    'ko-KR': '지갑 출금',
    'ar-AE': 'سحب المحفظة'
  },
  'Instalar V6MAX': {
    'pt-BR': 'Instalar V6MAX',
    'ko-KR': 'V6MAX 설치',
    'ar-AE': 'تثبيت V6MAX'
  },
  'Tentar Novamente': {
    'pt-BR': 'Tentar Novamente',
    'ko-KR': '다시 시도',
    'ar-AE': 'حاول مرة أخرى'
  },
  'Selecionar Site': {
    'pt-BR': 'Selecionar Site',
    'ko-KR': '사이트 선택',
    'ar-AE': 'اختر الموقع'
  },
  'Selecionar Idioma': {
    'pt-BR': 'Selecionar Idioma',
    'ko-KR': '언어 선택',
    'ar-AE': 'اختر اللغة'
  }
};

// 读取现有词典
let content = fs.readFileSync(DICT_PATH, 'utf8');

// 检查已存在的键
const existingKeys = new Set();
const keyRegex = /^\s*'([^']+)':\s*\{/gm;
let match;
while ((match = keyRegex.exec(content)) !== null) {
  existingKeys.add(match[1]);
}

// 找出需要添加的键
const toAdd = {};
let addedCount = 0;
for (const [key, value] of Object.entries(REMAINING)) {
  if (!existingKeys.has(key)) {
    toAdd[key] = value;
    addedCount++;
  }
}

console.log('已存在键数: ' + existingKeys.size);
console.log('需要添加: ' + addedCount);

if (addedCount === 0) {
  console.log('所有条目已存在，无需添加。');
  process.exit(0);
}

// 构建要插入的代码
let insertCode = '';
for (const [key, value] of Object.entries(toAdd)) {
  const pt = value['pt-BR'] || '';
  const ko = value['ko-KR'] || '';
  const ar = value['ar-AE'] || '';
  insertCode += `  '${key}': { 'pt-BR': '${pt.replace(/'/g, "\\'")}', 'ko-KR': '${ko.replace(/'/g, "\\'")}', 'ar-AE': '${ar.replace(/'/g, "\\'")}' },\n`;
}

// 在最后的 }; 之前插入
const lastBrace = content.lastIndexOf('};');
if (lastBrace === -1) {
  console.error('无法找到插入位置');
  process.exit(1);
}

const newContent = content.slice(0, lastBrace) + insertCode + content.slice(lastBrace);
fs.writeFileSync(DICT_PATH, newContent, 'utf8');

console.log('成功添加 ' + addedCount + ' 个条目到词典');
console.log('新词典大小: ' + (existingKeys.size + addedCount) + ' 条');

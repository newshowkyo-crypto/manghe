#!/usr/bin/env node
/**
 * 添加 userInfo 相关 i18n 键到所有语言
 */

const fs = require('fs');
const path = require('path');

const localesDir = path.resolve(__dirname, '../../h5/src/locales');

const translations = {
  'zh-CN': {
    'userInfo.not_set': '未设置',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': '邀请码',
    'userInfo.register_time': '注册时间',
    'userInfo.action_triggered': '触发动作: {value}',
    'userInfo.save_success': '修改成功',
    'userInfo.phone_invalid': '请输入正确的手机号',
    'userInfo.code_sent': '验证码已发送',
    'userInfo.code_required': '请输入验证码',
    'userInfo.bind_success': '绑定成功',
  },
  'zh-TW': {
    'userInfo.not_set': '未設置',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': '邀請碼',
    'userInfo.register_time': '註冊時間',
    'userInfo.action_triggered': '觸發動作: {value}',
    'userInfo.save_success': '修改成功',
    'userInfo.phone_invalid': '請輸入正確的手機號',
    'userInfo.code_sent': '驗證碼已發送',
    'userInfo.code_required': '請輸入驗證碼',
    'userInfo.bind_success': '綁定成功',
  },
  'en-US': {
    'userInfo.not_set': 'Not set',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': 'Invite Code',
    'userInfo.register_time': 'Registration Time',
    'userInfo.action_triggered': 'Action triggered: {value}',
    'userInfo.save_success': 'Saved successfully',
    'userInfo.phone_invalid': 'Please enter a valid phone number',
    'userInfo.code_sent': 'Verification code sent',
    'userInfo.code_required': 'Please enter verification code',
    'userInfo.bind_success': 'Bound successfully',
  },
  'ja-JP': {
    'userInfo.not_set': '未設定',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': '招待コード',
    'userInfo.register_time': '登録時間',
    'userInfo.action_triggered': 'アクション觸發: {value}',
    'userInfo.save_success': '保存しました',
    'userInfo.phone_invalid': '正しい電話番号を入力してください',
    'userInfo.code_sent': '認証コードを送信しました',
    'userInfo.code_required': '認証コードを入力してください',
    'userInfo.bind_success': '連携しました',
  },
  'ko-KR': {
    'userInfo.not_set': '설정 안 됨',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': '초대 코드',
    'userInfo.register_time': '가입 시간',
    'userInfo.action_triggered': '작업 트리거: {value}',
    'userInfo.save_success': '저장되었습니다',
    'userInfo.phone_invalid': '올바른 전화번호를 입력하세요',
    'userInfo.code_sent': '인증 코드가 전송되었습니다',
    'userInfo.code_required': '인증 코드를 입력하세요',
    'userInfo.bind_success': '연결되었습니다',
  },
  'es-ES': {
    'userInfo.not_set': 'No configurado',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': 'Código de Invitación',
    'userInfo.register_time': 'Fecha de Registro',
    'userInfo.action_triggered': 'Acción activada: {value}',
    'userInfo.save_success': 'Guardado correctamente',
    'userInfo.phone_invalid': 'Ingrese un número de teléfono válido',
    'userInfo.code_sent': 'Código de verificación enviado',
    'userInfo.code_required': 'Ingrese el código de verificación',
    'userInfo.bind_success': 'Vinculado correctamente',
  },
  'es-419': {
    'userInfo.not_set': 'No configurado',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': 'Código de Invitación',
    'userInfo.register_time': 'Fecha de Registro',
    'userInfo.action_triggered': 'Acción activada: {value}',
    'userInfo.save_success': 'Guardado correctamente',
    'userInfo.phone_invalid': 'Ingrese un número de teléfono válido',
    'userInfo.code_sent': 'Código de verificación enviado',
    'userInfo.code_required': 'Ingrese el código de verificación',
    'userInfo.bind_success': 'Vinculado correctamente',
  },
  'pt-BR': {
    'userInfo.not_set': 'Não configurado',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': 'Código de Convite',
    'userInfo.register_time': 'Data de Registro',
    'userInfo.action_triggered': 'Ação acionada: {value}',
    'userInfo.save_success': 'Salvo com sucesso',
    'userInfo.phone_invalid': 'Digite um número de telefone válido',
    'userInfo.code_sent': 'Código de verificação enviado',
    'userInfo.code_required': 'Digite o código de verificação',
    'userInfo.bind_success': 'Vinculado com sucesso',
  },
  'ar-AE': {
    'userInfo.not_set': 'غير محدد',
    'userInfo.uid': 'UID',
    'userInfo.invite_code': 'رمز الدعوة',
    'userInfo.register_time': 'وقت التسجيل',
    'userInfo.action_triggered': 'تم تشغيل الإجراء: {value}',
    'userInfo.save_success': 'تم الحفظ بنجاح',
    'userInfo.phone_invalid': 'الرجاء إدخال رقم هاتف صالح',
    'userInfo.code_sent': 'تم إرسال رمز التحقق',
    'userInfo.code_required': 'الرجاء إدخال رمز التحقق',
    'userInfo.bind_success': 'تم الربط بنجاح',
  },
};

for (const [lang, trans] of Object.entries(translations)) {
  const filePath = path.join(localesDir, lang + '.json');
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!data.userInfo) data.userInfo = {};
  Object.assign(data.userInfo, trans);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  console.log('Updated ' + lang);
}

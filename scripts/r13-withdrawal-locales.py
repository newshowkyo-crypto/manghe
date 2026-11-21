from pathlib import Path
import json
r=Path(__file__).resolve().parents[1]
labels={
'zh-CN':['余额提现','可提现余额','请先绑定本人银行卡'],
'zh-TW':['餘額提領','可提領餘額','請先綁定本人銀行卡'],
'en-US':['Wallet withdrawal','Available wallet balance','Please link a bank account in your name first'],
'es-419':['Retiro de saldo','Saldo disponible','Primero vincula una cuenta bancaria a tu nombre'],
'es-ES':['Retirada de saldo','Saldo disponible','Primero vincula una cuenta bancaria a tu nombre'],
'ja-JP':['ウォレット残高の出金','出金可能な残高','まず本人名義の銀行口座を登録してください'],
'pt-BR':['Saque da carteira','Saldo disponível','Primeiro vincule uma conta bancária em seu nome'],
'ko-KR':['지갑 잔액 출금','출금 가능한 잔액','먼저 본인 명의의 은행 계좌를 등록해 주세요'],
'ar-AE':['سحب رصيد المحفظة','رصيد المحفظة المتاح','يرجى ربط حساب مصرفي باسمك أولاً']}
for locale,values in labels.items():
 p=r/f'src/h5/src/locales/{locale}.json';d=json.loads(p.read_text('utf8'));d['Withdraw'].update(zip(['wallet_title','available_wallet','no_owned_bank'],values));p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

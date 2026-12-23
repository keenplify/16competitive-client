const en = {
  'withdraw.open': 'Withdraw',
  'withdraw.title': 'Withdraw P-Cash',
  'withdraw.close': 'Close withdrawal',
  'withdraw.balance': 'Available balance',
  'withdraw.channel': 'Withdrawal channel',
  'withdraw.amount': 'Amount (P-Cash)',
  'withdraw.amountHelp': 'Enter a whole P-Cash amount. 100 P-Cash = 1 USD.',
  'withdraw.all': 'Withdraw all',
  'withdraw.submit': 'Withdraw',
  'withdraw.submitting': 'Submitting…',
  'withdraw.success': 'Withdrawal request submitted.',
  'withdraw.disabled': 'Withdrawals are not enabled for your community yet.',
  'withdraw.noChannels': 'No withdrawal channels are available yet. Contact your community admin.',
  'withdraw.history': 'Withdrawal history',
  'withdraw.reload': 'Reload withdrawals',
  'withdraw.closeHistory': 'Close withdrawal history',
  'withdraw.empty': 'Your withdrawal requests will appear here.',
  'withdraw.loading': 'Loading withdrawals…',
  'withdraw.error': 'Could not submit the withdrawal. Try again.',
  'withdraw.invalidAmount': 'Enter a whole P-Cash amount of at least 1.',
  'withdraw.fieldRequired': '{{field}} is required.',
  'withdraw.unknownError': 'Could not load withdrawals. Try again.',
  'withdraw.status.REQUESTED': 'Requested',
  'withdraw.status.PENDING': 'Pending',
  'withdraw.status.SENT': 'Sent',
  'withdraw.status.PAID': 'Paid',
  'withdraw.status.CANCELLED': 'Cancelled',
  'withdraw.breakdown': 'What you can withdraw',
  'withdraw.canWithdraw': 'Can withdraw',
  'withdraw.canWithdrawHelp': 'P-Cash you paid for',
  'withdraw.spendOnly': 'Spend only',
  'withdraw.spendOnlyHelp': 'Free, reward and discounted P-Cash',
  'withdraw.totalBalance': 'Total balance',
  'withdraw.overLimit':
    'You can withdraw up to {{amount}} P-Cash. Free and reward P-Cash can be spent but not withdrawn.'
} as const

/** Strings without a translation here are shown in English. */
export const withdrawalTranslations = {
  en,
  ru: {
    ...en,
    'withdraw.breakdown': 'Что можно вывести',
    'withdraw.canWithdraw': 'Можно вывести',
    'withdraw.canWithdrawHelp': 'P-Cash, за который вы заплатили',
    'withdraw.spendOnly': 'Только для покупок',
    'withdraw.spendOnlyHelp': 'Бесплатный, наградной и купленный со скидкой P-Cash',
    'withdraw.totalBalance': 'Весь баланс',
    'withdraw.overLimit':
      'Вы можете вывести не больше {{amount}} P-Cash. Бесплатный и наградной P-Cash можно тратить, но нельзя вывести.'
  },
  tl: {
    ...en,
    'withdraw.breakdown': 'Ang puwede mong i-withdraw',
    'withdraw.canWithdraw': 'Puwedeng i-withdraw',
    'withdraw.canWithdrawHelp': 'P-Cash na binayaran mo',
    'withdraw.spendOnly': 'Panggastos lang',
    'withdraw.spendOnlyHelp': 'Libre, reward at may diskwentong P-Cash',
    'withdraw.totalBalance': 'Kabuuang balanse',
    'withdraw.overLimit':
      'Hanggang {{amount}} P-Cash lang ang puwede mong i-withdraw. Ang libre at reward na P-Cash ay puwedeng gastusin pero hindi puwedeng i-withdraw.'
  },
  th: {
    ...en,
    'withdraw.breakdown': 'ยอดที่ถอนได้',
    'withdraw.canWithdraw': 'ถอนได้',
    'withdraw.canWithdrawHelp': 'P-Cash ที่คุณจ่ายเงินซื้อ',
    'withdraw.spendOnly': 'ใช้จ่ายได้อย่างเดียว',
    'withdraw.spendOnlyHelp': 'P-Cash ที่ได้ฟรี ได้เป็นรางวัล หรือซื้อด้วยส่วนลด',
    'withdraw.totalBalance': 'ยอดคงเหลือทั้งหมด',
    'withdraw.overLimit':
      'คุณถอนได้สูงสุด {{amount}} P-Cash ส่วน P-Cash ที่ได้ฟรีและได้เป็นรางวัลใช้จ่ายได้แต่ถอนไม่ได้'
  },
  id: {
    ...en,
    'withdraw.breakdown': 'Yang bisa kamu tarik',
    'withdraw.canWithdraw': 'Bisa ditarik',
    'withdraw.canWithdrawHelp': 'P-Cash yang kamu bayar',
    'withdraw.spendOnly': 'Hanya untuk belanja',
    'withdraw.spendOnlyHelp': 'P-Cash gratis, hadiah, dan diskon',
    'withdraw.totalBalance': 'Total saldo',
    'withdraw.overLimit':
      'Kamu bisa menarik paling banyak {{amount}} P-Cash. P-Cash gratis dan hadiah bisa dibelanjakan tetapi tidak bisa ditarik.'
  },
  pt: {
    ...en,
    'withdraw.breakdown': 'O que você pode sacar',
    'withdraw.canWithdraw': 'Pode sacar',
    'withdraw.canWithdrawHelp': 'P-Cash que você pagou',
    'withdraw.spendOnly': 'Só para gastar',
    'withdraw.spendOnlyHelp': 'P-Cash grátis, de recompensa e com desconto',
    'withdraw.totalBalance': 'Saldo total',
    'withdraw.overLimit':
      'Você pode sacar até {{amount}} P-Cash. P-Cash grátis e de recompensa pode ser gasto, mas não sacado.'
  },
  ja: {
    ...en,
    'withdraw.breakdown': '出金できる金額',
    'withdraw.canWithdraw': '出金可能',
    'withdraw.canWithdrawHelp': 'お支払いいただいた P-Cash',
    'withdraw.spendOnly': '利用のみ',
    'withdraw.spendOnlyHelp': '無料・報酬・割引分の P-Cash',
    'withdraw.totalBalance': '残高合計',
    'withdraw.overLimit':
      '出金できるのは {{amount}} P-Cash までです。無料や報酬の P-Cash は使えますが、出金はできません。'
  },
  hi: {
    ...en,
    'withdraw.breakdown': 'आप कितना निकाल सकते हैं',
    'withdraw.canWithdraw': 'निकाल सकते हैं',
    'withdraw.canWithdrawHelp': 'वह P-Cash जिसके लिए आपने भुगतान किया',
    'withdraw.spendOnly': 'केवल खर्च के लिए',
    'withdraw.spendOnlyHelp': 'मुफ़्त, इनाम और छूट वाला P-Cash',
    'withdraw.totalBalance': 'कुल बैलेंस',
    'withdraw.overLimit':
      'आप अधिकतम {{amount}} P-Cash निकाल सकते हैं। मुफ़्त और इनाम वाला P-Cash खर्च किया जा सकता है, पर निकाला नहीं जा सकता।'
  }
} as const

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parsePaymentOrder,
  parsePaymentSnapshot,
  validatePaymentAmount,
  PCASH_PER_USDT,
  latestUnfinishedManualOrder
} from '../src/shared/payments.ts'

const order = {
  id: '12345678-1234-1234-1234-123456789abc',
  amount: 10,
  pCashAmount: 1000,
  status: 'PENDING',
  providerStatus: 'Pending',
  createdAt: new Date().toISOString(),
  checkoutUrl: 'https://app.paymento.io/gateway?token=0123456789abcdef0123456789abcdef'
}
test('PayMongo orders and history validate amounts, mode-independent URL restrictions and provider identity', () => {
  const paymongo = {
    ...order,
    provider: 'paymongo',
    currency: 'PHP',
    chargeMinor: 58000,
    checkoutUrl: 'https://pm.link/merchant/abc123'
  }
  assert.equal(parsePaymentOrder(paymongo).checkoutUrl, paymongo.checkoutUrl)
  assert.equal(
    parsePaymentSnapshot({
      enabled: false,
      pCash: 0,
      orders: [],
      paymongo: { enabled: true, currency: 'PHP', minorPerUsd: 5800, orders: [paymongo] }
    }).paymongo.orders[0].chargeMinor,
    58000
  )
  for (const patch of [
    { provider: 'unknown' },
    { currency: 'USD' },
    { chargeMinor: 0 },
    { chargeMinor: 1.1 },
    { pCashAmount: 1001 },
    { checkoutUrl: 'https://pm.link.evil.test/merchant/abc' },
    { checkoutUrl: 'https://user@pm.link/merchant/abc' },
    { checkoutUrl: 'https://pm.link/merchant/abc?next=evil' }
  ])
    assert.throws(() => parsePaymentOrder({ ...paymongo, ...patch }))
  assert.throws(() =>
    parsePaymentSnapshot({
      enabled: false,
      pCash: 0,
      orders: [],
      paymongo: { enabled: true, currency: 'PHP', minorPerUsd: 5800, orders: [order] }
    })
  )
})
test('whole USDT minimum and 100 P-Cash per USDT', () => {
  assert.equal(PCASH_PER_USDT, 100)
  for (const amount of [1, 5, 10, 50, 100, 200, 300, 400, 500, 10000])
    assert.equal(validatePaymentAmount(amount), amount)
  for (const amount of [0, -1, 1.05, 1.25, '1', 10001, Infinity, NaN, null])
    assert.throws(() => validatePaymentAmount(amount))
})
test('checkout URLs only open the Paymento HTTPS gateway', () => {
  assert.deepEqual(parsePaymentOrder(order), order)
  for (const checkoutUrl of [
    'javascript:alert(1)',
    'https://app.paymento.io.evil.test/gateway?token=0123456789abcdef',
    'http://app.paymento.io/gateway?token=0123456789abcdef',
    'https://app.paymento.io/elsewhere?token=0123456789abcdef',
    'https://user:pass@app.paymento.io/gateway?token=0123456789abcdef',
    `${order.checkoutUrl}&redirect=https://evil.test`,
    `${order.checkoutUrl}&token=0123456789abcdef`
  ]) {
    assert.throws(() => parsePaymentOrder({ ...order, checkoutUrl }))
  }
})
test('wallet and order snapshots reject malformed backend data', () => {
  assert.equal(
    parsePaymentSnapshot({ enabled: true, pCash: 1000, orders: [order] }).orders.length,
    1
  )
  for (const patch of [
    { status: 'FAKE' },
    { pCashAmount: 1.5 },
    { pCashAmount: -1 },
    { createdAt: 'no' },
    { checkoutUrl: undefined }
  ]) {
    assert.throws(() => parsePaymentOrder({ ...order, ...patch }))
  }
  for (const pCash of [-1, 1.5, '100', Infinity])
    assert.throws(() => parsePaymentSnapshot({ enabled: true, pCash, orders: [] }))
})

test('terminal payment states never expose an old checkout link', () => {
  for (const status of ['CREATING', 'CREDITED', 'EXPIRED', 'CANCELLED', 'FAILED']) {
    assert.equal(parsePaymentOrder({ ...order, status }).checkoutUrl, null)
  }
  assert.equal(parsePaymentOrder(order).checkoutUrl, order.checkoutUrl)
})

test('expired checkout tokens are hidden independently of payment settlement status', () => {
  const expired = parsePaymentOrder({ ...order, checkoutExpiresAt: '2000-01-01T00:00:00Z' })
  assert.equal(expired.checkoutUrl, null)
  assert.equal(expired.status, 'PENDING')
  assert.equal(
    parsePaymentOrder({ ...order, checkoutExpiresAt: '2100-01-01T00:00:00Z' }).checkoutUrl,
    order.checkoutUrl
  )
  for (const checkoutExpiresAt of [null, 123, 'not-a-date'])
    assert.throws(() => parsePaymentOrder({ ...order, checkoutExpiresAt }))
})

test('manual transfers validate persistent QR images, exact quotes and server-controlled credits', async () => {
  const { parseManualOrder, parseManualSnapshot, validateTransferDetails } =
    await import('../src/shared/payments.ts')
  const method = {
    name: 'GCash',
    currency: 'PHP',
    minorPerUsd: 5800,
    accountName: 'Merchant',
    accountNumber: '09123456789',
    instructions: 'Scan QRPH',
    qrImage: 'data:image/png;base64,aGVsbG8='
  }
  const manual = {
    id: order.id,
    methodId: order.id,
    method,
    amount: 5,
    pCashAmount: 500,
    transferMinor: 29000,
    status: 'AWAITING_TRANSFER',
    reference: null,
    senderName: null,
    reviewNote: null,
    createdAt: order.createdAt
  }
  assert.equal(parseManualOrder(manual).transferMinor, 29000)
  assert.equal(parseManualOrder(manual).method.autoApprove, undefined)
  assert.equal(
    parseManualOrder({ ...manual, method: { ...manual.method, autoApprove: true } }).method
      .autoApprove,
    true
  )
  assert.equal(
    parseManualSnapshot({ methods: [{ id: order.id, ...method }], orders: [manual] }).methods[0]
      .qrImage,
    method.qrImage
  )
  for (const patch of [
    { pCashAmount: 501 },
    { transferMinor: 1 },
    { status: 'CREDITED' },
    { method: { ...method, qrImage: 'data:image/svg+xml,<svg/>' } },
    { method: { ...method, currency: 'XXX' } }
  ])
    assert.throws(() => parseManualOrder({ ...manual, ...patch }))
  assert.throws(() => validateTransferDetails('Buyer', 'A'.repeat(65)))
  assert.equal(validateTransferDetails('Buyer', '9048412345678').reference, '9048412345678')
  assert.deepEqual(validateTransferDetails(' Buyer ', ' REF12 '), {
    senderName: 'Buyer',
    reference: 'REF12'
  })
  for (const [sender, reference] of [
    ['', 'REF123'],
    ['Buyer', '1234'],
    ['Buyer', null]
  ])
    assert.throws(() => validateTransferDetails(sender, reference))
})

test('P-Cash entry preserves 100 P-Cash per whole dollar and rejects fractional-dollar quantities', async () => {
  const { usdFromPCash } = await import('../src/shared/payments.ts')
  for (const [amount, usd] of [
    ['100', 1],
    ['500', 5],
    ['1000', 10],
    ['50000', 500],
    ['1000000', 10000]
  ])
    assert.equal(usdFromPCash(amount), usd)
  for (const amount of ['', '0', '5', '99', '105', '125', '100.5', '1e3', '-100', '1000001'])
    assert.equal(usdFromPCash(amount), null)
})

test('Philippine account, locale and timezone hints prefer PayMongo and US accounts prefer Polar', async () => {
  const { preferredPaymentProvider } = await import('../src/shared/payment-preference.ts')
  assert.equal(preferredPaymentProvider('PH', 'UTC', ['en-US']), 'paymongo')
  assert.equal(preferredPaymentProvider(null, 'Asia/Manila', ['en-US']), 'paymongo')
  assert.equal(preferredPaymentProvider(null, 'UTC', ['en-PH']), 'paymongo')
  assert.equal(preferredPaymentProvider(null, 'UTC', ['fil']), 'paymongo')
  assert.equal(preferredPaymentProvider('US', 'America/New_York', ['en-US']), 'polar')
})

test('community checkout defaults to its own GCash number even with a US locale', async () => {
  const {topUpMethods} = await import('../src/shared/payment-preference.ts')
  const community = '583704ab-6fc5-4b58-8fc2-d91cf1d7c051'
  const data = {enabled:true, paymongo:{enabled:true}, manual:{methods:[
    {id:'shared',name:'GCash',currency:'PHP'},
    {id:'other',name:'GCash',currency:'PHP',communityId:'other-community'},
    {id:'own',name:'GCash - partner',currency:'PHP',communityId:community}
  ]}}
  assert.deepEqual(topUpMethods('paymento','community_gcash',data,community).map(m=>m.id), ['own'])
  assert.equal(topUpMethods('paymento',null,data)[0].id,'paymento')
})

test('a visitor to a brand-only community page falls back to the platform methods', async () => {
  const {topUpMethods} = await import('../src/shared/payment-preference.ts')
  const community = '583704ab-6fc5-4b58-8fc2-d91cf1d7c051'
  // A non-member's snapshot holds no methods of this community, only the platform's and their own community's.
  const visitor = {enabled:true, paymongo:{enabled:true}, polar:{enabled:true}, manual:{methods:[
    {id:'paypal',name:'PayPal',currency:'USD'},
    {id:'qrph',name:'QRPH (Maya)',currency:'PHP'},
    {id:'home',name:'GCash',currency:'PHP',communityId:'visitor-home-community'}
  ]}}
  const options = topUpMethods('paymongo','community_gcash',visitor,community)
  assert.deepEqual(options.map(m=>m.id), ['paymongo','polar','paymento','paypal','qrph'])
  assert.equal(options[0].disabled, false)
  assert.ok(options.every(m=>!('communityId' in m)))
  // Nothing enabled anywhere still gives a list the dialog can mark unavailable.
  assert.deepEqual(topUpMethods('polar',null,{enabled:false},community).map(m=>[m.id,m.disabled]), [['polar',true],['paymento',true],['paymongo',true]])
})

test('Philippine checkout lists Polar above Paymento when PayMongo is unavailable', async () => {
  const { preferredPaymentProvider, topUpMethods } = await import('../src/shared/payment-preference.ts')
  const preferred = preferredPaymentProvider('PH', 'Asia/Manila', ['en-PH'])
  const snapshot = { enabled: true, paymongo: { enabled: false }, polar: { enabled: true } }
  const options = topUpMethods(preferred, null, snapshot)
  assert.deepEqual(options.map(({ id }) => id), ['paymongo', 'polar', 'paymento'])
  assert.equal(options.find(({ disabled }) => !disabled)?.id, 'polar')
})

test('a community that sells round local amounts credits P-Cash at the exchange rate', async () => {
  const { localMinorFromAmount, parseManualOrder, parseManualSnapshot, pCashFromLocalMinor, validateLocalMinor } =
    await import('../src/shared/payments.ts')
  // ₱100 at ₱64.19 per dollar buys 155 P-Cash.
  assert.equal(pCashFromLocalMinor(10_000, 6419), 155)
  assert.equal(localMinorFromAmount('100', 6419), 10_000)
  assert.equal(localMinorFromAmount('641900', 6419), 64_190_000)
  // Less than a dollar's worth, above the limit, and anything but whole units are refused.
  for (const value of ['64', '641901', '100.5', '', '-100', '1e3'])
    assert.equal(localMinorFromAmount(value, 6419), null)
  // A currency sold at a fixed price (2 P-Cash per peso) sets its own minimum: ₱30 buys 60.
  assert.equal(localMinorFromAmount('30', 5000, 3000), 3000)
  assert.equal(pCashFromLocalMinor(3000, 5000), 60)
  assert.equal(localMinorFromAmount('29', 5000, 3000), null)
  assert.equal(localMinorFromAmount('30', 5000), null)
  assert.equal(
    parseManualSnapshot({
      methods: [{ id: '11111111-1111-4111-8111-111111111111', name: 'GCash', currency: 'PHP', minorPerUsd: 5000, minTopUpMinor: 3000, accountName: 'A', accountNumber: '1', instructions: '', qrImage: null }],
      orders: []
    }).methods[0].minTopUpMinor,
    3000
  )
  assert.equal(validateLocalMinor(10_000), 10_000)
  for (const value of [10_050, 99, '10000', 1.5, 2_000_000_000])
    assert.throws(() => validateLocalMinor(value))

  const method = {
    name: 'GCash',
    currency: 'PHP',
    minorPerUsd: 6419,
    accountName: 'Merchant',
    accountNumber: '09123456789',
    instructions: 'Send the exact amount',
    qrImage: null
  }
  const local = {
    id: order.id,
    methodId: order.id,
    method,
    amount: 2,
    pCashAmount: 155,
    transferMinor: 10_000,
    status: 'AWAITING_TRANSFER',
    reference: null,
    senderName: null,
    reviewNote: null,
    createdAt: order.createdAt
  }
  assert.equal(parseManualOrder(local).pCashAmount, 155)
  assert.throws(() => parseManualOrder({ ...local, pCashAmount: 200 }))
  const methods = parseManualSnapshot({
    methods: [{ id: order.id, ...method, localAmounts: true }, { id: order.id, ...method }],
    orders: [local]
  }).methods
  assert.deepEqual(
    methods.map((entry) => entry.localAmounts),
    [true, undefined]
  )
})

test('the newest unfinished transfer top-up is offered for resuming', () => {
  assert.equal(latestUnfinishedManualOrder(null), null)
  assert.equal(latestUnfinishedManualOrder({}), null)
  assert.equal(
    latestUnfinishedManualOrder({
      manual: { methods: [], orders: [{ id: 'a', status: 'APPROVED', createdAt: '2026-12-21T03:00:00Z' }] }
    }),
    null
  )
  const orders = [
    { id: 'old', status: 'AWAITING_TRANSFER', createdAt: '2026-12-20T01:00:00Z' },
    { id: 'done', status: 'APPROVED', createdAt: '2026-12-21T05:00:00Z' },
    { id: 'newest', status: 'SUBMITTED', createdAt: '2026-12-21T04:00:00Z' },
    { id: 'gone', status: 'CANCELLED', createdAt: '2026-12-21T06:00:00Z' },
    { id: 'no', status: 'REJECTED', createdAt: '2026-12-21T07:00:00Z' }
  ]
  assert.equal(latestUnfinishedManualOrder({ manual: { methods: [], orders } })?.id, 'newest')
})

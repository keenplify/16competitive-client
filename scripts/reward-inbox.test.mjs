/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript tooling cannot declare TypeScript return types. */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
const dir = await mkdtemp(join(tmpdir(), '16c-rewards-'))
after(() => rm(dir, { recursive: true, force: true }))
async function bundled(entry, name) {
  const file = join(dir, name + '.mjs')
  await build({
    entryPoints: [entry],
    outfile: file,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent'
  })
  return import(pathToFileURL(file))
}
const { parseRewardInbox, combineRewards, validRewardIds } = await bundled(
  'src/shared/reward-inbox.ts',
  'contract'
)
const { rewardRarity } = await bundled(
  'src/renderer/src/features/rewards/reward-rarity.ts',
  'rarity'
)
const { useRewardInbox: store } = await bundled(
  'src/renderer/src/features/rewards/reward-inbox.store.ts',
  'store'
)
const reward = (n, amount = 150, type = 'POINTS') => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  type,
  itemId: type,
  amount,
  name: null,
  weaponKey: null,
  imagePath: null
})
test('consolidates currency and identical stickers without changing receipts', () => {
  const receipts = [
    reward(1),
    reward(2, 80),
    reward(3, 10, 'P_CASH'),
    { ...reward(4, 1, 'STICKER'), itemId: 'sticker' },
    { ...reward(5, 2, 'STICKER'), itemId: 'sticker' }
  ]
  assert.deepEqual(
    combineRewards(receipts).map((r) => r.amount),
    [230, 10, 3]
  )
  assert.equal(receipts[0].amount, 150)
})
test('rejects unsafe media, malformed receipts and duplicate acknowledgments', () => {
  assert.equal(parseRewardInbox({ rewards: [reward(1)] }).rewards.length, 1)
  for (const fields of [
    { amount: -1 },
    { amount: Infinity },
    { imagePath: 'file:///private' },
    { previewRotation: [NaN, 0, 0] },
    { type: 'TOKEN' },
    { type: 'SKIN', itemId: '../../private' }
  ]) {
    assert.throws(() => parseRewardInbox({ rewards: [{ ...reward(1), ...fields }] }))
  }
  assert.throws(() => parseRewardInbox({ rewards: [reward(1), reward(1)] }))
  assert.equal(validRewardIds([reward(1).id, reward(1).id]), false)
  assert.equal(validRewardIds(['all']), false)
})
test('cash has the high-rarity reveal and items match existing shop tiers', () => {
  assert.equal(rewardRarity(reward(1)), 'FIELD')
  assert.equal(rewardRarity(reward(2, 1, 'P_CASH')), 'RELIC')
  assert.equal(
    rewardRarity({ ...reward(3, 1, 'SKIN'), weaponKey: 'ak47', pricePoints: 10000 }),
    'CRIMSON'
  )
  assert.equal(rewardRarity({ ...reward(4, 1, 'STICKER'), pricePoints: 3500 }), 'VANGUARD')
})
test('a displayed batch stays frozen, failed consumption retries exact IDs, then loads new arrivals', async () => {
  let pending = [reward(1), reward(2, 80)]
  let reject = true
  const calls = []
  globalThis.window = {
    api: {
      rewards: {
        pending: async () => ({ rewards: pending }),
        consume: async (ids) => {
          calls.push(ids)
          if (reject) throw Error('offline')
        }
      }
    }
  }
  store.getState().setOwner('a')
  await store.getState().load()
  pending = [reward(3, 50)]
  await store.getState().load()
  assert.equal(store.getState().receipts.length, 2)
  await assert.rejects(store.getState().consume())
  assert.equal(store.getState().receipts.length, 2)
  reject = false
  await store.getState().consume()
  assert.deepEqual(calls[0], calls[1])
  assert.equal(store.getState().receipts.length, 0)
  await store.getState().load()
  assert.equal(store.getState().receipts[0].amount, 50)
})
test('late load and consume responses cannot cross an account switch', async () => {
  let resolveLoad
  globalThis.window.api.rewards.pending = () =>
    new Promise((resolve) => {
      resolveLoad = resolve
    })
  store.getState().setOwner('a2')
  const loading = store.getState().load()
  store.getState().setOwner('b')
  resolveLoad({ rewards: [reward(4)] })
  await loading
  assert.deepEqual(store.getState().receipts, [])
  globalThis.window.api.rewards.pending = async () => ({ rewards: [reward(5)] })
  await store.getState().load()
  let resolveConsume
  globalThis.window.api.rewards.consume = () =>
    new Promise((resolve) => {
      resolveConsume = resolve
    })
  const consuming = store.getState().consume()
  store.getState().setOwner('c')
  await store.getState().load()
  resolveConsume()
  await consuming
  assert.equal(store.getState().receipts.length, 1)
  assert.equal(store.getState().owner, 'c')
})
test('all rarity cues are distinct bounded original PCM audio with fade-outs', async () => {
  const cues = await Promise.all(
    ['field', 'forge', 'strike', 'vanguard', 'neon', 'crimson', 'relic', 'vault'].map((name) =>
      readFile(`src/renderer/public/audio/sfx/reward-${name}.wav`)
    )
  )
  assert.equal(new Set(cues.map((b) => b.toString('base64'))).size, 8)
  for (const wav of cues) {
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    const count = (wav.length - 44) / 2
    assert.ok(count / wav.readUInt32LE(24) < 0.8)
    let peak = 0
    for (let i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)))
    assert.ok(peak > 1000 && peak < 32767)
    assert.ok(Math.abs(wav.readInt16LE(wav.length - 2)) < 20)
  }
})

test('checkout reveals each confirmed top-up alone and keeps game rewards pending', async () => {
  const game = reward(10)
  const purchase = { ...reward(11, 100, 'P_CASH'), itemId: 'TOP_UP' }
  let pending = [game]
  window.api.rewards.pending = async () => ({ rewards: pending })
  window.api.rewards.consume = async (ids) => {
    pending = pending.filter((receipt) => !ids.includes(receipt.id))
  }
  store.getState().setOwner('buyer')
  await store.getState().load(true)
  assert.deepEqual(store.getState().receipts, [])
  await store.getState().load()
  pending.push(purchase)
  await store.getState().load(true)
  assert.deepEqual(store.getState().receipts, parseRewardInbox({ rewards: [purchase] }).rewards)
  await store.getState().consume()
  assert.deepEqual(pending, [game])
})

test('sticker cases validate catalog artwork, weighted tiers and the returned consumable', async () => {
  const { parseCases, parseCaseShop, parseCaseReward } = await bundled(
    'src/shared/cases.ts',
    'sticker-cases'
  )
  const id = reward(1).id
  const imagePath = 'media/16competitive/stickers/' + 'a'.repeat(64) + '/image.png'
  const sticker = {
    type: 'STICKER',
    id: 'ace-clutch-holo',
    name: 'Ace Clutch Co. (Holo)',
    stickerTier: 4,
    imagePath
  }
  const box = {
    id,
    name: 'Sticker Case 1',
    keyName: 'Sticker Case 1 Key',
    stickerCover: imagePath,
    cases: 1,
    keys: 1,
    instanceId: id,
    pool: [sticker]
  }
  assert.equal(parseCases([box])[0].pool[0].imagePath, imagePath)
  assert.equal(
    parseCaseShop([{ ...box, casePoints: 0, keyPoints: null, stickerCase: true }])[0].stickerCase,
    true
  )
  assert.throws(() => parseCases([{ ...box, pool: [{ ...sticker, imagePath: '../bad.png' }] }]))
  const result = {
    ...reward(2, 1, 'STICKER'),
    name: sticker.name,
    itemId: sticker.id,
    imagePath,
    stickerTier: 4
  }
  assert.equal(rewardRarity(parseCaseReward(result)), 'NEON')
  assert.throws(() => parseCaseReward({ ...result, stickerTier: 7 }))
})

test('case shop reads P Cash prices for a P Cash-only community', async () => {
  const { parseCaseShop, parseCasePurchase, parseCaseBalance, casePrices } = await bundled(
    'src/shared/cases.ts',
    'case-pcash'
  )
  const base = { id: '11111111-1111-4111-8111-111111111111', name: 'Case', keyName: 'Key' }
  const [points] = parseCaseShop([{ ...base, casePoints: 400, keyPoints: 100 }])
  assert.deepEqual(casePrices(points), [{ currency: 'POINTS', casePrice: 400, keyPrice: 100 }])
  const [cash] = parseCaseShop([
    { ...base, casePoints: null, keyPoints: null, casePCash: 4, keyPCash: 1 }
  ])
  assert.deepEqual(casePrices(cash), [{ currency: 'P_CASH', casePrice: 4, keyPrice: 1 }])
  const [both] = parseCaseShop([
    { ...base, casePoints: 1200, keyPoints: 300, casePCash: 4, keyPCash: 1 }
  ])
  assert.deepEqual(
    casePrices(both).map((prices) => prices.currency),
    ['P_CASH', 'POINTS']
  )
  const [none] = parseCaseShop([{ ...base, casePoints: null, keyPoints: null }])
  assert.equal(casePrices(none).length, 1)
  assert.throws(() => parseCaseShop([{ ...base, casePoints: null, keyPoints: null, casePCash: -1 }]))
  assert.equal(
    parseCasePurchase({ id: base.id, kind: 'BUNDLE', price: 5, currency: 'P_CASH' }).currency,
    'P_CASH'
  )
  assert.equal('currency' in parseCasePurchase({ id: base.id, kind: 'CASE', price: 5 }), false)
  assert.throws(() => parseCasePurchase({ id: base.id, kind: 'CASE', price: 5, currency: 'USD' }))
  assert.deepEqual(parseCaseBalance({ points: 10 }), { points: 10 })
  assert.deepEqual(parseCaseBalance({ points: 10, pCash: 3 }), { points: 10, pCash: 3 })
  assert.throws(() => parseCaseBalance({ points: 10, pCash: 'x' }))
})

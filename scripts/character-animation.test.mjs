/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import {
  presentationModelPath,
  sourcePlayerModelPath
} from '../src/renderer/src/features/party/party-models.ts'
import {
  characterAnimationLabels,
  lobbyAnimationIndexFor,
  resolveAnimationIndex,
  lobbySequenceLabelFor
} from '../src/renderer/src/features/party/character-animation.ts'

const context = vm.createContext({ Map, Set })
const source = ts.transpileModule(
  await readFile(
    new URL('../src/renderer/src/features/party/lobby-animation-source.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }
).outputText
const module = new vm.SourceTextModule(source, { context })
await module.link(
  () =>
    new vm.SyntheticModule(
      ['lobbySequenceLabelFor'],
      function () {
        this.setExport('lobbySequenceLabelFor', lobbySequenceLabelFor)
      },
      { context }
    )
)
await module.evaluate()
const { lobbyAnimationSource } = module.namespace

test('presentation aliases resolve back to the selected local character', () => {
  for (const name of ['arctic', 'gign', 'gsg9', 'guerilla', 'leet', 'sas', 'terror', 'urban']) {
    const path = `player/${name}/${name}.mdl`
    assert.equal(sourcePlayerModelPath(presentationModelPath(path)), path)
  }
  assert.equal(
    sourcePlayerModelPath('models/16competitive/player_ct/custom/p.mdl'),
    'models/16competitive/player_ct/custom/p.mdl'
  )
})

const model = (...labels) => ({ sequences: labels.map((label) => ({ label })) })
test('party and character previews prefer the matching lobby idle over stock aiming', () => {
  assert.equal(lobbyAnimationIndexFor(model('death', 'ref_aim_ak47', 'idle_rifle'), 'ak47'), 2)
  assert.equal(
    resolveAnimationIndex(
      model('death', 'ref_aim_rifle', 'IDLE_RIFLE'),
      characterAnimationLabels('m4a1')
    ),
    2
  )
})
test('stock models fall back to the appropriate weapon pose', () => {
  for (const [weapon, pose] of [
    ['ak47', 'ak47'],
    ['m4a1', 'rifle'],
    ['elite', 'dualpistols'],
    ['mp5navy', 'mp5'],
    ['hegrenade', 'grenade']
  ]) {
    assert.equal(lobbyAnimationIndexFor(model('death', 'idle1', `ref_aim_${pose}`), weapon), 2)
  }
})
test('custom models without lobby or aiming animations choose idle before first sequence', () => {
  assert.equal(lobbyAnimationIndexFor(model('death', 'idle', 'idle1'), 'ak47'), 2)
  assert.equal(lobbyAnimationIndexFor(model('death', 'IDLE'), 'ak47'), 1)
  assert.equal(lobbyAnimationIndexFor(model('custom_pose'), 'ak47'), 0)
})

test('unrecognized labels fall back to the GoldSrc idle activity', () => {
  assert.equal(
    lobbyAnimationIndexFor(
      {
        sequences: [
          { label: 'death', activity: 20 },
          { label: 'custom_rest', activity: 1 }
        ]
      },
      'ak47'
    ),
    1
  )
})

const rig = (bones, labels = ['idle_rifle']) => ({
  bones: bones.map(([name, parent]) => ({ name, parent })),
  ...model(...labels)
})
test('lobby animation matches reordered bones and keeps the selected model untouched', () => {
  const player = rig(
    [
      ['root', -1],
      ['right', 0],
      ['left', 0]
    ],
    ['idle1']
  )
  const donor = rig(
    [
      ['ROOT', -1],
      ['LEFT', 0],
      ['RIGHT', 0]
    ],
    ['idle_smg', 'idle_rifle']
  )
  const before = structuredClone(player)
  const selection = lobbyAnimationSource(player, donor, 'ak47')
  assert.equal(selection.sequenceIndex, 1)
  assert.deepEqual(Array.from(selection.boneIndices), [0, 2, 1])
  assert.deepEqual(player, before)
})
test('incompatible skeletons and missing weapon animations fall back to the model own pose', () => {
  const player = rig([
    ['root', -1],
    ['hand', 0]
  ])
  for (const donor of [
    rig([
      ['root', -1],
      ['other', 0]
    ]),
    rig([
      ['root', -1],
      ['hand', -1]
    ]),
    rig(
      [
        ['root', -1],
        ['hand', 0]
      ],
      ['idle_pistol']
    ),
    rig([
      ['root', -1],
      ['hand', 0],
      ['HAND', 0]
    ])
  ])
    assert.equal(lobbyAnimationSource(player, donor, 'ak47'), null)
  assert.equal(lobbyAnimationSource(rig([]), player, 'ak47'), null)
})
test('all eight bundled characters provide each supported weapon idle', async () => {
  for (const name of ['arctic', 'gign', 'gsg9', 'guerilla', 'leet', 'sas', 'terror', 'urban']) {
    const bytes = await readFile(
      new URL(`../resources/lobby-models/${name}_lobby.mdl`, import.meta.url)
    )
    const nameAt = (offset) =>
      bytes
        .subarray(offset, offset + 32)
        .toString()
        .split('\0')[0]
    const bones = Array.from({ length: bytes.readInt32LE(140) }, (_, i) => {
      const offset = bytes.readInt32LE(144) + i * 112
      return { name: nameAt(offset), parent: bytes.readInt32LE(offset + 32) }
    })
    const sequences = Array.from({ length: bytes.readInt32LE(164) }, (_, i) => ({
      label: nameAt(bytes.readInt32LE(168) + i * 176)
    }))
    const donor = { bones, sequences }
    for (const weapon of ['ak47', 'usp', 'awp', 'mp5navy', 'knife']) {
      assert.ok(
        lobbyAnimationSource({ bones, sequences: [{ label: 'idle1' }] }, donor, weapon),
        `${name}: ${weapon}`
      )
    }
    assert.equal(lobbyAnimationSource(donor, donor, 'hegrenade'), null)
  }
})

const readLobbyRig = async (name) => {
  const bytes = await readFile(
    new URL(`../resources/lobby-models/${name}_lobby.mdl`, import.meta.url)
  )
  const nameAt = (offset) =>
    bytes
      .subarray(offset, offset + 32)
      .toString()
      .split('\0')[0]
  return {
    bones: Array.from({ length: bytes.readInt32LE(140) }, (_, i) => {
      const offset = bytes.readInt32LE(144) + i * 112
      return { name: nameAt(offset), parent: bytes.readInt32LE(offset + 32) }
    }),
    sequences: Array.from({ length: bytes.readInt32LE(164) }, (_, i) => ({
      label: nameAt(bytes.readInt32LE(168) + i * 176)
    }))
  }
}

test('CT and T rigs cannot borrow each other lobby animation', async () => {
  const ct = await readLobbyRig('gsg9')
  const t = await readLobbyRig('terror')
  const own = (rig) => ({ bones: rig.bones, sequences: [{ label: 'idle1' }] })
  assert.ok(lobbyAnimationSource(own(ct), await readLobbyRig('gign'), 'knife'))
  assert.equal(lobbyAnimationSource(own(ct), t, 'knife'), null)
  assert.equal(lobbyAnimationSource(own(t), ct, 'knife'), null)
})

test('the lobby donor is the first bundled model whose rig matches', async () => {
  const rigs = Object.fromEntries(
    await Promise.all(
      ['arctic', 'gign', 'gsg9', 'guerilla', 'leet', 'sas', 'terror', 'urban'].map(async (name) => [
        `lobby/${name}_lobby.mdl`,
        await readLobbyRig(name)
      ])
    )
  )
  const reads = []
  const donorContext = vm.createContext({
    Map,
    Set,
    Boolean,
    window: {
      api: {
        models: {
          read: async (path) => {
            reads.push(path)
            return path
          }
        }
      }
    }
  })
  const donorSource = ts.transpileModule(
    await readFile(
      new URL('../src/renderer/src/features/party/lobby-animation-donor.ts', import.meta.url),
      'utf8'
    ),
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const exportsFor = {
    '../../libs/web-hlmv/lib/modelDataParser': {
      parseModelCached: (key) => rigs[key] ?? key
    },
    './lobby-animation-source': { lobbyAnimationSource },
    './party-models': {
      LOBBY_PLAYER_MODELS: Object.keys(rigs).map((path) =>
        path.replace(/^lobby\/(\w+)_lobby\.mdl$/, 'player/$1/$1.mdl')
      ),
      presentationModelPath
    }
  }
  const donorModule = new vm.SourceTextModule(donorSource, { context: donorContext })
  await donorModule.link(
    (specifier) =>
      new vm.SyntheticModule(
        Object.keys(exportsFor[specifier]),
        function () {
          for (const [name, value] of Object.entries(exportsFor[specifier]))
            this.setExport(name, value)
        },
        { context: donorContext }
      )
  )
  await donorModule.evaluate()
  const { findLobbyAnimationDonor } = donorModule.namespace
  const ctPlayer = { bones: rigs['lobby/gsg9_lobby.mdl'].bones, sequences: [{ label: 'idle1' }] }

  const donor = await findLobbyAnimationDonor(ctPlayer, 'knife', 'player/terror/terror.mdl')

  assert.equal(reads[0], 'lobby/terror_lobby.mdl')
  assert.ok(lobbyAnimationSource(ctPlayer, rigs[donor], 'knife'))
  assert.notEqual(donor, 'lobby/terror_lobby.mdl')
})

test('Classic Mode keeps a chosen stock character and replaces custom ones', async () => {
  const { classicModelPath } = await import('../src/renderer/src/features/party/party-models.ts')
  const slot = 'player/gign/gign.mdl'
  assert.equal(classicModelPath('player/leet/leet.mdl', slot), 'player/leet/leet.mdl')
  assert.equal(classicModelPath('models/16competitive/player_ct/a1/p.mdl', slot), slot)
  assert.equal(classicModelPath(null, slot), slot)
})

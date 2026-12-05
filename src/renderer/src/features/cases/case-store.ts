import { isKeylessCapsule } from '../../../../shared/cases'
import { createStore } from 'zustand/vanilla'
import type { InventoryCase } from '../../../../shared/cases'
import type { RewardReceipt } from '../../../../shared/reward-inbox'
type Stage = 'inspect' | 'request' | 'unlock' | 'roulette' | 'reward' | 'saving'
type CaseView = { item: InventoryCase; stage: Stage; reward: RewardReceipt | null }
interface State {
  items: InventoryCase[]
  failed: boolean
  loading: boolean
  view: CaseView | null
}
export function createCaseStore() {
  const store = createStore<State>(() => ({ items: [], failed: false, loading: true, view: null }))
  let generation = 0
  async function load() {
    const seq = ++generation
    store.setState({ loading: true, failed: false })
    try {
      const items = await window.api.cases.inventory()
      if (seq === generation) store.setState({ items, loading: false })
    } catch {
      if (seq === generation) store.setState({ loading: false, failed: true })
    }
  }
  function inspect(item: InventoryCase) {
    store.setState({ view: { item, stage: 'inspect', reward: null } })
  }
  function advance(from: Stage, to: Stage) {
    const v = store.getState().view
    if (v?.stage === from) store.setState({ view: { ...v, stage: to } })
  }
  async function open() {
    const v = store.getState().view
    if (
      v?.stage !== 'inspect' ||
      !v.item.instanceId ||
      (!isKeylessCapsule(v.item) && !(v.item.matchingKeys ?? v.item.keys))
    )
      return
    advance('inspect', 'request')
    try {
      const reward = await window.api.cases.open(v.item.instanceId)
      store.setState({ view: { ...v, stage: v.item.capsule ? 'roulette' : 'unlock', reward } })
      void load()
    } catch (e) {
      if (/KEY_MISSING|CASE_MISSING/.test(String(e))) {
        store.setState({ view: null })
        void load()
      } else advance('request', 'inspect')
      throw e
    }
  }
  function nextCase(state: State) {
    const current = state.view?.item
    if (!current || state.loading || state.failed) return undefined
    return state.items.find(
      (i) =>
        i.id === current.id &&
        i.instanceId &&
        i.instanceId !== current.instanceId &&
        (isKeylessCapsule(i) || (i.matchingKeys ?? i.keys) > 0) &&
        i.pool.length > 0
    )
  }
  async function acknowledge(repeat = false, returnToPreview = false) {
    const v = store.getState().view
    if (v?.stage !== 'reward' || !v.reward) return
    advance('reward', 'saving')
    try {
      let preview: InventoryCase | null = null
      if (returnToPreview && !repeat) {
        try {
          preview = await window.api.cases.preview(v.item.id)
        } catch (error) {
          // The last copy of an unlisted capsule no longer has a preview.
          if (!String(error).includes('CASE_MISSING')) throw error
        }
      }
      await window.api.rewards.consume([v.reward.id])
      const next = repeat && nextCase(store.getState())
      if (next) {
        inspect(next)
        await open()
      } else if (preview) inspect(preview)
      else store.setState({ view: null })
    } catch (e) {
      advance('saving', 'reward')
      throw e
    }
  }
  return {
    store,
    load,
    inspect,
    open,
    advance,
    acknowledge,
    nextCase,
    close: () => store.setState({ view: null })
  }
}
export type CaseStore = ReturnType<typeof createCaseStore>

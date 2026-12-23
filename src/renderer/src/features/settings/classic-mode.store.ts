import { create } from 'zustand'

interface ClassicMode {
  enabled: boolean
  saving: boolean
  reset(): void
  refresh(): Promise<void>
  save(enabled: boolean): Promise<void>
}

let generation = 0
export const useClassicMode = create<ClassicMode>((set, get) => ({
  enabled: false,
  saving: false,
  reset() {
    generation++
    set({ enabled: false, saving: false })
  },
  async refresh() {
    if (get().saving) return
    const request = ++generation
    try {
      const enabled = await window.api.auth.classicMode()
      if (request === generation) set({ enabled })
    } catch {
      // Keep the last confirmed value until the next foreground refresh.
    }
  },
  async save(enabled) {
    const request = ++generation
    set({ saving: true })
    try {
      const confirmed = await window.api.auth.classicMode(enabled)
      if (request !== generation || confirmed !== enabled) throw new Error('Preference not saved')
      set({ enabled })
    } finally {
      if (request === generation) set({ saving: false })
    }
  }
}))

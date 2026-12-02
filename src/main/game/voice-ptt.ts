import { normalizeVoicePttKey, goldSrcKeyCode } from '../../shared/voice-ptt-keys'
export { normalizeVoicePttKey, goldSrcKeyCode } from '../../shared/voice-ptt-keys'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type VoiceTalkChannel = 'team' | 'party'
const DEFAULT_TEAM_KEY = 'K'
const DEFAULT_PARTY_KEY = 'V'
const POLL_MS = 30

export interface VoicePttSession {
  keys: string[]
  attachNative(directory: string): Promise<void>
  stop(): void
}

export const prepareVoicePtt = (
  onPtt: (active: boolean, channel: VoiceTalkChannel) => void,
  configuredKeys?: string
): VoicePttSession => {
  const [rawTeam, rawParty] = configuredKeys?.split('|', 2) ?? []
  const team = normalizeVoicePttKey(rawTeam || DEFAULT_TEAM_KEY)
  let party = normalizeVoicePttKey(rawParty || DEFAULT_PARTY_KEY)
  if (party === team) party = team === 'B' ? 'N' : 'B'
  const codes = [goldSrcKeyCode(team), goldSrcKeyCode(party)]
  let timer: NodeJS.Timeout | null = null
  let reading = false
  let stopped = false
  let active = [false, false]
  let statePath = ''

  const reset = (): void => {
    for (let index = 0; index < 2; index++) {
      if (active[index]) onPtt(false, index === 0 ? 'team' : 'party')
    }
    active = [false, false]
  }

  const poll = async (): Promise<void> => {
    if (reading || stopped) return
    reading = true
    try {
      const contents = await readFile(statePath, 'ascii')
      if (stopped) return
      const match = /^([01]) ([01])\n$/.exec(contents)
      if (!match) return
      const next = [match[1] === '1', match[2] === '1']
      for (let index = 0; index < 2; index++) {
        if (next[index] !== active[index]) onPtt(next[index], index === 0 ? 'team' : 'party')
      }
      active = next
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        console.warn('[VoicePTT] native state unavailable', error)
      reset()
    } finally {
      reading = false
    }
  }

  return {
    keys: [team, party],
    attachNative: async (directory) => {
      if (stopped || timer) return
      // The in-game module reads two GoldSrc key codes and leaves game binds alone.
      await writeFile(join(directory, 'ptt.keys'), `${codes[0]} ${codes[1]}\n`, {
        encoding: 'ascii',
        mode: 0o600
      })
      statePath = join(directory, 'ptt.state')
      timer = setInterval(() => void poll(), POLL_MS)
      timer.unref()
    },
    stop: () => {
      stopped = true
      if (timer) clearInterval(timer)
      timer = null
      reset()
    }
  }
}

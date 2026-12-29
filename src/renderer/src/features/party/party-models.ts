import type { PartyMember } from '../../../../shared/party'

export const LOBBY_PLAYER_MODELS = [
  'player/arctic/arctic.mdl',
  'player/gign/gign.mdl',
  'player/gsg9/gsg9.mdl',
  'player/guerilla/guerilla.mdl',
  'player/leet/leet.mdl',
  'player/sas/sas.mdl',
  'player/terror/terror.mdl',
  'player/urban/urban.mdl'
] as const

const LOBBY_PRESENTATION_MODELS = Object.fromEntries(
  LOBBY_PLAYER_MODELS.map((modelPath) => {
    const modelName = modelPath.split('/')[1]
    return [modelPath, `lobby/${modelName}_lobby.mdl`]
  })
) as Readonly<Record<string, string>>

/** Classic Mode keeps a chosen stock character and replaces only custom ones. */
export const classicModelPath = (selected: string | null, fallback: string): string =>
  selected && selected.toLowerCase() in LOBBY_PRESENTATION_MODELS ? selected : fallback

/** Uses a bundled, lobby-animated variant while preserving the selected CS character model. */
export const presentationModelPath = (modelPath: string): string =>
  LOBBY_PRESENTATION_MODELS[modelPath.toLowerCase()] ?? modelPath

/** Recover the selected character's actual game path from its presentation alias. */
export const sourcePlayerModelPath = (modelPath: string): string => {
  const match = /^lobby\/(arctic|gign|gsg9|guerilla|leet|sas|terror|urban)_lobby\.mdl$/i.exec(
    modelPath
  )
  const name = match?.[1].toLowerCase()
  return name ? `player/${name}/${name}.mdl` : modelPath
}

export const modelForSlot = (slot: number, member: PartyMember | null): string => {
  const seed = member?.id ?? `open-slot-${slot}`
  let hash = 0
  for (const character of seed) hash = (hash * 31 + character.charCodeAt(0)) | 0
  return LOBBY_PLAYER_MODELS[Math.abs(hash + slot * 17) % LOBBY_PLAYER_MODELS.length]
}

import { parseModelCached } from '../../libs/web-hlmv/lib/modelDataParser'
import { lobbyAnimationSource } from './lobby-animation-source'
import { LOBBY_PLAYER_MODELS, presentationModelPath } from './party-models'

const donorReads = new Map<string, Promise<ArrayBuffer | null>>()

const readDonor = (path: string): Promise<ArrayBuffer | null> => {
  let read = donorReads.get(path)
  if (!read) {
    read = window.api.models
      .read(path)
      .then((buffer) => {
        parseModelCached(buffer)
        return buffer
      })
      .catch(() => {
        donorReads.delete(path)
        return null
      })
    donorReads.set(path, read)
  }
  return read
}

/**
 * Finds a bundled lobby model whose rig matches the player's. CT and T stock rigs differ
 * (T models carry a Bomb bone; hooded CT models add forearm twists only SAS has), so one donor
 * would leave many custom characters on their own aim sequence.
 */
export const findLobbyAnimationDonor = async (
  playerBuffer: ArrayBuffer,
  weaponKey: string,
  preferredModelPath?: string
): Promise<ArrayBuffer | null> => {
  const player = parseModelCached(playerBuffer)
  const paths = [
    ...new Set(
      [preferredModelPath, ...LOBBY_PLAYER_MODELS]
        .filter((path): path is string => Boolean(path))
        .map(presentationModelPath)
    )
  ]
  for (const path of paths) {
    const buffer = await readDonor(path)
    if (buffer && lobbyAnimationSource(player, parseModelCached(buffer), weaponKey)) return buffer
  }
  return null
}

// Match assets remain confined to versioned, launcher-owned game directories.
export const BUNDLED_PING_ASSET_PATHS = [
  'sprites/16competitive/ping/v3/markers.spr',
  'models/16competitive/ping/v2/ef_gundrop.mdl',
  'models/16competitive/ping/v2/ef_gundrop_red.mdl',
  'sound/16competitive/ping/v1/ping.wav',
  'sound/16competitive/ping/v1/item.wav',
  'sound/16competitive/ping/v1/enemy.wav'
] as const

export const isBundledPingAssetPath = (path: string): boolean =>
  (BUNDLED_PING_ASSET_PATHS as readonly string[]).includes(path)

// Teammate tag sprites the server draws: two fixed sheets and one name sprite per
// username. The backend sends a SHA-256 for each because the path is not hashed.
const TEAMMATE_TAG_ASSET_PATH =
  /^sprites\/16competitive\/tag\/v1\/(?:weapons\.spr|health\.spr|names\/[A-Za-z0-9_]{1,31}\.spr)$/

export const isTeammateTagAssetPath = (path: string): boolean => TEAMMATE_TAG_ASSET_PATH.test(path)

// Fixed winner showcase resources require the full digest from the match manifest.
export const isFinishAssetPath = (path: string): boolean =>
  path === 'models/16competitive/finish/v2/gait.mdl' ||
  /^sprites\/16competitive\/finish\/v1\/(?:type|victoryspaced|defeatspaced|awardplate|compactplate|accolades2|accolades3|banners|accoladeses)\.spr$/.test(
    path
  )

const versionedPaths = [
  /^models\/16competitive\/[a-z0-9_]+\/([a-f0-9]{16,64})\/(?:view|player|world|v|p|w)\.mdl$/,
  /^sound\/16competitive\/[a-z0-9_]+\/([a-f0-9]{16,64})\/action\.wav$/,
  /^sound\/16competitive\/music\/([a-f0-9]{32})\/audio\.wav$/,
  /^sprites\/16competitive\/[a-z0-9_]+\/([a-f0-9]{16,64})\/(?:explosion|e)\.spr$/,
  /^sprites\/16competitive\/system\/([a-f0-9]{16,64})\/gas\.spr$/
]

export const versionedGameAssetHash = (path: string): string | null => {
  // Winter loadouts use named models with the first eight digest digits in the filename.
  const winterModel =
    /^models\/16competitive\/winter\/([a-f0-9]{16})\/(?:plain|snow|fl|sh|[pw]|v2_(?:rc|ps|cm))_([a-f0-9]{8})\.mdl$/.exec(
      path
    )
  if (winterModel && winterModel[1].startsWith(winterModel[2])) return winterModel[1]
  const winterSplat = /^models\/16competitive\/winter\/([a-f0-9]{16})\/splat\.mdl$/.exec(path)
  if (winterSplat) return winterSplat[1]
  for (const pattern of versionedPaths) {
    const match = pattern.exec(path)
    if (match) return match[1]
  }
  return null
}

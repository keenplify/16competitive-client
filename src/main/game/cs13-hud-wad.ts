import { createHash, randomUUID } from 'node:crypto'
import { link, lstat, readFile, unlink, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import distribution from '../../../resources/cs13-setup/distribution.json' with { type: 'json' }

export const stockCs13WadHash = '2d766ef964049f0a6be6644b12c5d2f628cbfc63cfb8106e7df01caa31f90588'
const repairablePackages = new Set([
  distribution.sha256,
  '3101fe58cfec70d2902cd2249748e97a26ebe95590090a574eda644bbae8d0f0'
])

async function fileInfo(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
}

/** GoldSrc loads the stock HUD textures from this WAD when entering a map. */
export async function ensureCs13HudWad(root: string): Promise<void> {
  const mod = join(root, 'cstrk13')
  if (!(await fileInfo(mod))?.isDirectory()) throw new Error('Invalid CS 1.3 mod directory')
  const target = join(mod, 'cached.wad')
  const existing = await fileInfo(target)
  if (existing) {
    if (!existing.isFile() || !existing.size) throw new Error('Invalid CS 1.3 HUD WAD')
    return
  }
  const bundled = process.resourcesPath && join(process.resourcesPath, 'cs13-setup', 'cached.wad')
  const source =
    bundled && (await fileInfo(bundled)) ? bundled : resolve('resources/cs13-setup/cached.wad')
  const sourceInfo = await fileInfo(source)
  if (!sourceInfo?.isFile() || sourceInfo.size !== 129636)
    throw new Error('Stock CS 1.3 HUD WAD is missing')
  const bytes = await readFile(source)
  if (createHash('sha256').update(bytes).digest('hex') !== stockCs13WadHash)
    throw new Error('Could not verify the stock CS 1.3 HUD WAD')
  const temp = join(mod, `.16c-hud-${randomUUID()}.tmp`)
  await writeFile(temp, bytes, { flag: 'wx' })
  try {
    await link(temp, target).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST' || !(await fileInfo(target))?.isFile()) throw error
    })
  } finally {
    await unlink(temp)
  }
}

export async function repairManagedCs13Hud(folder: string, dataRoot: string): Promise<void> {
  const games = join(dataRoot, 'games')
  const storage = join(games, 'cs13')
  const packageId = basename(folder)
  const target = join(storage, packageId)
  if (!repairablePackages.has(packageId) || resolve(folder) !== resolve(target)) return
  for (const path of [games, storage, target]) {
    if (!(await fileInfo(path))?.isDirectory()) return
  }
  const receipt = join(target, '.16competitive-won-install')
  const info = await fileInfo(receipt)
  if (
    !info?.isFile() ||
    info.size !== packageId.length ||
    (await readFile(receipt, 'utf8')) !== packageId
  )
    return
  await ensureCs13HudWad(target)
}

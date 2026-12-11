/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Build the base game archive for the managed NextClient from a Steam Half-Life folder.
//
//   node scripts/package-goldsrc-base.mjs "<Steam>/steamapps/common/Half-Life" <output.tar.zst>
//
// Take the folder from Steam's steam_legacy branch with Counter-Strike installed, freshly
// verified. Only game files are packed. Player settings and state, downloaded content and
// anything the launcher or helper put there are left out; config.cfg is skipped by name and
// never opened. Prints the values for resources/nextclient/distribution.json.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { readdir, rename, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { constants, createZstdCompress } from 'node:zlib'

const skippedNames =
  /^(?:config\.cfg|userconfig\.cfg|voice_ban\.dt|steam_autocloud\.vdf|custom\.hpk|tempdecal\.wad|client_original\.dll|.*\.(?:log|dem|tmp|dmp|sav))$/i
const skippedPaths =
  /(?:^|\/)(?:16competitive|papamo)[^/]*(?:\/|$)|^cstrike_downloads\/|^platform\/config\/|\/save\//i

export async function gameFiles(game, sub = '') {
  const files = []
  const entries = await readdir(join(game, sub), { withFileTypes: true })
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = sub ? `${sub}/${entry.name}` : entry.name
    if (entry.isDirectory()) files.push(...(await gameFiles(game, path)))
    else if (entry.isFile() && !skippedNames.test(entry.name) && !skippedPaths.test(path))
      files.push(path)
  }
  return files
}

/** One ustar header for a plain file: fixed mode, owner and time, so the archive is reproducible. */
export function tarHeader(path, size) {
  let name = path
  let prefix = ''
  if (Buffer.byteLength(name) > 100) {
    const cut = path.indexOf('/', Math.max(0, Buffer.byteLength(path) - 101))
    prefix = path.slice(0, cut)
    name = path.slice(cut + 1)
  }
  if (!name || Buffer.byteLength(name) > 100 || Buffer.byteLength(prefix) > 155)
    throw new Error(`Path does not fit a ustar header: ${path}`)
  const header = Buffer.alloc(512)
  header.write(name, 0)
  header.write('0000644\0', 100)
  header.write('0000000\0', 108)
  header.write('0000000\0', 116)
  header.write(size.toString(8).padStart(11, '0') + '\0', 124)
  header.write('00000000000\0', 136)
  header.write('        ', 148)
  header.write('0', 156)
  header.write('ustar\0' + '00', 257)
  header.write(prefix, 345)
  header.write(
    header
      .reduce((sum, byte) => sum + byte, 0)
      .toString(8)
      .padStart(6, '0') + '\0 ',
    148
  )
  return header
}

async function* tar(game, files, counted) {
  for (const path of files) {
    const { size } = await stat(join(game, path))
    counted.unpackedBytes += size
    yield tarHeader(path, size)
    let read = 0
    for await (const chunk of createReadStream(join(game, path))) {
      read += chunk.length
      yield chunk
    }
    if (read !== size) throw new Error(`File changed while packing: ${path}`)
    if (size % 512) yield Buffer.alloc(512 - (size % 512))
  }
  yield Buffer.alloc(1024)
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())
) {
  const [gameArgument, outputArgument] = process.argv.slice(2)
  if (!gameArgument || !outputArgument?.endsWith('.tar.zst'))
    throw new Error('Usage: package-goldsrc-base.mjs <Half-Life folder> <output.tar.zst>')
  const game = resolve(gameArgument)
  const output = resolve(outputArgument)
  await stat(join(game, 'hw.dll'))
  await stat(join(game, 'cstrike', 'liblist.gam'))
  const files = await gameFiles(game)
  const counted = { unpackedBytes: 0 }
  await pipeline(
    tar(game, files, counted),
    createZstdCompress({
      params: {
        [constants.ZSTD_c_compressionLevel]: 19,
        // 64 MB window: the launcher's decoder accepts it without raising its memory limit.
        [constants.ZSTD_c_windowLog]: 26,
        [constants.ZSTD_c_enableLongDistanceMatching]: 1
      }
    }),
    createWriteStream(output + '.tmp')
  )
  await rename(output + '.tmp', output)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(output)) hash.update(chunk)
  console.log(
    JSON.stringify(
      {
        sha256: hash.digest('hex'),
        sizeBytes: (await stat(output)).size,
        ...counted,
        files: files.length
      },
      null,
      2
    )
  )
}

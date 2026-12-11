// Create or update the managed native-Linux NextClient copy, outside the launcher UI.
//
//   node scripts/nextclient-linux-setup.mjs [Steam Half-Life folder] [storage folder]
//
// Needs Steam's native Linux Half-Life with Counter-Strike on the steam_legacy branch. The copy
// goes where the launcher keeps managed games; Steam's own folder is only read.
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'

const home = homedir()
const steamGame =
  process.argv[2] ??
  [
    join(home, '.steam/steam/steamapps/common/Half-Life'),
    join(home, '.local/share/Steam/steamapps/common/Half-Life'),
    join(home, '.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common/Half-Life'),
    join(home, 'snap/steam/common/.local/share/Steam/steamapps/common/Half-Life')
  ].find((path) => existsSync(join(path, 'hw.so')))
if (!steamGame) throw new Error('Steam Half-Life folder not found; pass it as the first argument.')
const storage = process.argv[3] ?? join(home, '.config/16competitive-client/games/nextclient')

const temporary = await mkdtemp(join(tmpdir(), 'nextclient-linux-setup-'))
try {
  const bundle = join(temporary, 'setup.cjs')
  await build({
    stdin: {
      contents:
        "export * from './src/main/game/nextclient-linux.ts'; export * from './src/main/game/nextclient-fork-release.ts'",
      resolveDir: join(import.meta.dirname, '..'),
      loader: 'ts'
    },
    outfile: bundle,
    platform: 'node',
    format: 'cjs',
    bundle: true,
    logLevel: 'error'
  })
  const { githubForkReleases, installLinuxNextClient, updateLinuxNextClient } = createRequire(
    import.meta.url
  )(bundle)
  const signal = AbortSignal.timeout(30 * 60_000)
  console.log(`Steam game: ${steamGame}`)
  let phase = ''
  const script = await installLinuxNextClient(
    storage,
    steamGame,
    githubForkReleases,
    (progress) => {
      if (progress.phase !== phase) console.log((phase = progress.phase))
    },
    signal
  )
  console.log(
    `Release check: ${await updateLinuxNextClient(dirname(script), githubForkReleases, signal)}`
  )
  console.log(`\nReady. With Steam running, start it with:\n  "${script}" -game cstrike`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}

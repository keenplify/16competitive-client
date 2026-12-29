import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { createWorkFolder, removeWorkFolders } from './work-folder.mjs'

test('build folders are deleted, also after a crash, and nothing else is', async () => {
  const parent = await mkdtemp(join(tmpdir(), '16c-work-folder-'))
  try {
    const mine = await createWorkFolder(parent)
    await mkdir(join(mine, 'source/.git'), { recursive: true })
    await writeFile(join(mine, 'source/.git/object'), 'read-only, as Git leaves them')
    await chmod(join(mine, 'source/.git/object'), 0o444)

    const player = join(parent, 'player-files')
    await mkdir(player)
    await writeFile(join(player, 'keep'), 'keep')
    await symlink(player, join(mine, 'link'), 'junction')

    const dead = spawnSync(process.execPath, ['-e', '']).pid
    await mkdir(join(parent, '16r-crash1'))
    await writeFile(join(parent, '16r-crash1/owner.pid'), String(dead))
    await mkdir(join(parent, '16r-other1'))
    await writeFile(join(parent, '16r-other1/owner.pid'), String(process.ppid))
    await mkdir(join(parent, '16r-foreign'))

    await removeWorkFolders(parent)
    assert.ok(!(await readdir(parent)).includes(basename(mine)))
    assert.deepEqual((await readdir(parent)).sort(), ['16r-foreign', '16r-other1', 'player-files'])
    assert.equal(await readFile(join(player, 'keep'), 'utf8'), 'keep')
  } finally {
    await rm(parent, { recursive: true, force: true })
  }
})

test('a Windows build on a PC writes only inside the folder it is given', async () => {
  const script = await readFile(new URL('./windows-build.ps1', import.meta.url), 'utf8')
  const fixed = script.split(/\r?\n/).filter((line) => line.includes('C:\\16c-build'))
  // The build VM's own folders, the search path and an optional game fixture.
  for (const line of fixed)
    assert.match(line, /if \(\$Folder\)|^\$env:Path = |^# |won-validation/, line)
})

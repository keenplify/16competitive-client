/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Short: some build paths come close to Windows' 260-character limit.
const prefix = '16r-'
const owner = 'owner.pid'

const running = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

/** One folder for everything a build writes, inside the system's temp folder. */
export async function createWorkFolder(parent = tmpdir()) {
  const folder = await mkdtemp(join(parent, prefix))
  await writeFile(join(folder, owner), String(process.pid))
  return folder
}

/** Deletes this process's work folders and those of releases that were killed. */
export async function removeWorkFolders(parent = tmpdir()) {
  for (const name of await readdir(parent)) {
    if (!name.startsWith(prefix)) continue
    const folder = join(parent, name)
    let pid
    try {
      pid = Number(await readFile(join(folder, owner), 'utf8'))
    } catch {
      continue // Not one of ours.
    }
    if (!Number.isSafeInteger(pid) || pid <= 0) continue
    if (pid !== process.pid && running(pid)) continue
    try {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
    } catch (error) {
      // Kept with its owner file, so the next release tries again.
      await writeFile(join(folder, owner), String(pid)).catch(() => {})
      console.error(`Could not delete the build folder ${folder}: ${error.message}`)
    }
  }
}

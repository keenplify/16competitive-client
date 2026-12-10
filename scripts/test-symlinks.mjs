import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Windows junctions need no privilege and are reported as links, like POSIX dir symlinks. */
export const directoryLinkType = process.platform === 'win32' ? 'junction' : 'dir'

/**
 * Windows refuses file symlinks without Developer Mode or elevation. Tests that need one
 * skip only that check there; anywhere else a failure is a real error.
 */
export const fileSymlinksAllowed = await (async () => {
  const directory = await mkdtemp(join(tmpdir(), '16c-symlink-probe-'))
  try {
    const target = join(directory, 'target')
    await writeFile(target, '')
    await symlink(target, join(directory, 'link'))
    return true
  } catch (error) {
    if (process.platform === 'win32' && error?.code === 'EPERM') return false
    throw error
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})()

export const fileSymlinkSkip = fileSymlinksAllowed
  ? false
  : 'file symlinks need Developer Mode or elevation on Windows'

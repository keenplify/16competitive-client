import { execFileSync } from 'node:child_process'
import { releaseEnvironment } from './local-release/environment.mjs'

const env = { ...process.env, ...(await releaseEnvironment(process.cwd())) }
execFileSync('npm', ['run', 'build'], { env, stdio: 'inherit' })
execFileSync(
  process.execPath,
  ['--experimental-strip-types', 'scripts/check-release-backend.mjs'],
  {
    env,
    stdio: 'inherit'
  }
)
execFileSync('electron-builder', ['--mac', '--arm64', '--publish', 'never'], {
  env,
  stdio: 'inherit'
})

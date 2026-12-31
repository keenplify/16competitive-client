/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Production runs each API from /root/.cache/16competitive/batch-<rev>/source
// (and the PH coordinator from batch-<rev>/ph-source on sg). Each of those
// folders serves the web client through its web-client-dist symlink, so a web
// release builds web-<tag> once on sg, copies it to every region and repoints
// the links of the batches that are running. The old /root/16competitive
// checkout is not part of this.
const cacheRoot = '/root/.cache/16competitive'
const allowedHosts = new Set(['sg', 'na', 'ws'])
const liveDirPattern = /^\/root\/\.cache\/16competitive\/batch-[0-9a-f]+\/(?:source|ph-source)$/
const tagPattern = /^v\d{4}\.\d{3,4}\.\d+$/

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
}

/** Runs a fixed command on a host and returns its output. Every interpolated value is validated first. */
function ssh(host, command) {
  return run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', host, command])
}

export function releaseWebHosts() {
  const hosts = process.env.RELEASE_WEB_HOSTS?.split(',').map((host) => host.trim()) ?? [
    'sg',
    'na',
    'ws'
  ]
  if (
    !hosts.length ||
    hosts.some((host) => !allowedHosts.has(host)) ||
    new Set(hosts).size !== hosts.length
  ) {
    throw new Error('RELEASE_WEB_HOSTS must list each desired host once, using only sg, na, or ws.')
  }
  return hosts
}

/**
 * Lists the batch folders whose API process is running: the Rust program (bin/c16-api)
 * or, on a host still on the TypeScript backend, bun src/index.ts.
 */
const liveDirsCommand = `for p in $(pgrep -f 'bin/c16-api|bun src/index.ts'); do readlink /proc/$p/cwd; done | sort -u`

/** Keeps only well-formed batch folders from the remote process listing. */
export function parseLiveDirs(output) {
  return [...new Set(output.split('\n').map((line) => line.trim()))].filter((line) =>
    liveDirPattern.test(line)
  )
}

/** The script file the built index.html loads, used to confirm what a host serves. */
export function entryScript(html) {
  return /\bindex-[A-Za-z0-9_-]+\.js\b/.exec(html)?.[0] ?? null
}

export function deployWebClient(tag, hosts = releaseWebHosts()) {
  if (!tagPattern.test(tag)) throw new Error(`Invalid client release tag: ${tag}`)
  if (!hosts.length || hosts.some((host) => !allowedHosts.has(host))) {
    throw new Error('Invalid web release hosts.')
  }
  const commit = run('git', ['rev-parse', `${tag}^{commit}`]).trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`Could not resolve ${tag} to a commit.`)

  const web = `${cacheRoot}/web-${tag}`
  const archive = `${web}.tgz`

  const sgDirs = parseLiveDirs(ssh('sg', liveDirsCommand))
  const buildSource = sgDirs.find((dir) => dir.endsWith('/source'))
  if (!buildSource) throw new Error('No running API batch was found on sg to build in.')

  console.log(`Building ${tag} web client once on sg in ${buildSource}...`)
  // Build into a side folder and rename it only after it succeeded, so a rerun
  // never serves a half-built client and can reuse a finished one.
  const hash = ssh(
    'sg',
    `set -e; export PATH=/root/.bun/bin:$PATH; if [ ! -s ${web}/index.html ]; then rm -rf ${web}.build; cd ${buildSource}; WEB_CLIENT_REF=${commit} WEB_CLIENT_DIST_DIR=${web}.build bash src/scripts/build-web-client.sh >&2; test -s ${web}.build/index.html; rm -rf ${web}; mv ${web}.build ${web}; fi; tar -C ${web} -czf ${archive} .; sha256sum ${archive} | cut -d' ' -f1`
  ).trim()
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('The sg web build did not report a checksum.')
  const script = entryScript(ssh('sg', `cat ${web}/index.html`))
  if (!script) throw new Error('The built index.html does not load an index script.')

  // sg cannot reach the other regions over SSH, so the archive goes through this machine.
  const local = mkdtempSync(join(tmpdir(), 'web-release-'))
  const localArchive = join(local, `web-${tag}.tgz`)
  const failedHosts = []
  try {
    if (hosts.some((host) => host !== 'sg')) run('scp', ['-q', `sg:${archive}`, localArchive])
    for (const host of hosts) {
      console.log(`Installing the ${tag} web client on ${host}...`)
      try {
        if (host !== 'sg') {
          run('scp', ['-q', localArchive, `${host}:${archive}.part`])
          ssh(
            host,
            `set -e; cd ${cacheRoot}; mv ${archive}.part ${archive}; echo '${hash}  ${archive}' | sha256sum -c - >/dev/null; rm -rf ${web}.next; mkdir ${web}.next; tar -xzf ${archive} -C ${web}.next; test -s ${web}.next/index.html; rm -rf ${web}; mv ${web}.next ${web}; rm -f ${archive}`
          )
        }
        const dirs = host === 'sg' ? sgDirs : parseLiveDirs(ssh(host, liveDirsCommand))
        if (!dirs.length) throw new Error(`No running API batch was found on ${host}.`)
        for (const dir of dirs) {
          // Repoint the link atomically; a real directory here is unexpected, so stop instead of replacing it.
          ssh(
            host,
            `set -e; test -L ${dir}/web-client-dist; ln -sfn ${web} ${dir}/web-client-dist.new; mv -T ${dir}/web-client-dist.new ${dir}/web-client-dist`
          )
          console.log(`${host}: ${dir} now serves web-${tag}.`)
        }
        const served = ssh(
          host,
          `port=$(grep -h '^PORT=' /root/16competitive/.env 2>/dev/null | cut -d= -f2 | head -1); curl -sL -m 20 "http://127.0.0.1:\${port:-3000}/pwa/" || true`
        )
        if (entryScript(served) !== script) {
          throw new Error(`${host} does not serve ${script} after the switch.`)
        }
        console.log(`${host} web client is ready.`)
      } catch (error) {
        failedHosts.push(host)
        console.error(
          `Web client installation failed on ${host}.`,
          error instanceof Error ? error.message : error
        )
      }
    }
  } finally {
    rmSync(local, { recursive: true, force: true })
    try {
      ssh('sg', `rm -f ${archive}`)
    } catch {
      /* a leftover archive is harmless */
    }
  }
  if (failedHosts.length) {
    throw new Error(
      `${tag} was pushed, but web client installation failed on: ${failedHosts.join(', ')}.`
    )
  }
}

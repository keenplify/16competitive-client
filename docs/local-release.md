# Local releases

Run `npm run release:local` from a clean client checkout. `npm run release`
continues to use hosted build runners. Both commands publish the same GitHub
Releases, updater metadata, and web clients. Hosted workflows are dispatched
explicitly by `release`; `release:local` does not use Actions. Pushing a tag alone
no longer starts a hosted build.

Both release commands run `verify:web` before creating a release tag: the web
regression tests must pass and the browser renderer must build successfully.
The hosted release workflow runs the same check before packaging. After desktop
publication, the release script builds and deploys the web renderer from the exact
release tag, including helper onboarding changes. Windows and Linux x64 web-helper
binaries for Windows x64, Linux x64, and Linux ARM64 are rebuilt when their source
or embedded native assets change; unchanged binaries can be reused from the previous
release. ARM64 game launch still depends on a compatible local GoldSrc environment.

The command runs on Linux x64 and on Windows x64. It checks Docker, GitHub CLI
authentication, the Windows build tools and production endpoints before creating
tags. Linux x64/ARM64 builds always run in Debian Bookworm containers. Windows
builds run in the dedicated `16competitive-build-win11` KVM VM on a Linux host, and
directly on the PC on a Windows host. Source is transferred as an archive of the
exact committed revision, without `.env` files or GitHub credentials. The normal
launcher checks and native tests still run. Partial or modified artifact caches
are rebuilt rather than published.

Build state is under `~/.local/share/16competitive-build/`.

## Windows host

Install these once:

- Docker Desktop with the WSL 2 engine, running Linux containers.
- Visual Studio 2022 Build Tools with the C++ workload and CMake. A newer Visual
  Studio beside it is ignored; the build pins 2022.
- Rust with the `x86_64-pc-windows-msvc` and `i686-pc-windows-msvc` targets.
- Node.js 22 or newer, PowerShell 7, Git and Git LFS.
- The GitHub CLI, signed in to an account that can publish releases.

Run the command from PowerShell, so that SSH uses the Windows key agent. To check
the build tools alone:

```powershell
pwsh -NoProfile -File scripts/local-release/windows-build.ps1 -CheckOnly
```

The release cleans up after itself. Each build writes to one folder in your temp
folder, named `16r-` and six characters, and deletes it when the build ends, fails
or is stopped with Ctrl+C. A folder left by a crash or power cut goes at the next
release. Docker keeps the three tool images and the download cache for the next
release, about 7 GB; the volumes with the source are deleted. To build the images
again after a `Dockerfile` change, run `docker image rm` for each `16c-release-`
image. A finished build stays in
`%USERPROFILE%\.local\share\16competitive-build` only until it is published. The
release needs 25 GB free while it runs. Troubleshoot > Clean / Purge data in Docker
Desktop gives Docker's space back; it deletes everything in Docker, and the next
release builds the images again. Containers use Docker volumes instead of the Windows file system, so Linux permissions and line
endings survive. The signing credentials live in the same place as on Linux,
`%USERPROFILE%\.config\16competitive-release\credentials.json`. Instead of a file
mode, the command checks that only your account, SYSTEM and Administrators can read
the credentials and the key.

## Linux host: the Windows VM

Helper builds need PowerShell 7 (`pwsh`) in the VM. The bootstrap does not install
it: put the x64 MSI from the PowerShell releases on GitHub in the VM once, or the
helper build stops at its start. The VM has six CPU
threads, 8 GB RAM, a 120 GB virtual disk, UEFI and TPM 2.0. It uses the official
Windows 11 Enterprise LTSC evaluation, which expires after its evaluation period.
It does not use the existing Windows VM or physical game disks. Open its console:

```sh
virt-viewer --connect qemu:///session 16competitive-build-win11
```

Complete Windows first-run setup using the prepared `build` account. The seed
bootstrap installs Visual Studio 2022 C++ Build Tools, Git, Node 22, Rust and
OpenSSH, checking installer signatures or official archive hashes. Progress is
in `C:\16c-build\bootstrap.log`; successful setup creates `C:\16c-build\ready`.
If first-run execution fails, open PowerShell as Administrator and run
`powershell.exe -NoProfile -ExecutionPolicy Bypass -File <seed-drive>:\bootstrap.ps1`.
The initial generated account password is stored privately on the host in
`~/.local/share/16competitive-build/windows/initial-password`.

SSH uses a dedicated host-generated key and only listens on host loopback port 2222. After first setup, register its host key locally:

```sh
ssh-keyscan -p 2222 127.0.0.1 > ~/.local/share/16competitive-build/windows/known_hosts
```

The command requires this pinned key on every build. It never disables host-key
checking. Keep the VM and its build directory private; it contains private helper
source. Signing and publisher credentials are not transferred to it.

## Build settings

Only `API_BASE_URL`, `MATCHMAKING_WS_URL`, `DISCORD_CLIENT_ID`, and
`DISCORD_LARGE_IMAGE_KEY` are forwarded to the containers and VM. They are build
settings that appear in the packaged launcher, not secrets. Machine-specific
`DISCORD_IPC_PATH`, database credentials, signing keys, and arbitrary environment
variables are not forwarded.

Settings load from `.env`, `.env.production`, `.env.production.local`, then
`.env.release.local`; exported shell variables take precedence. The `.env.*`
files remain ignored by Git. Use `.env.release.local` to override development
endpoints without changing the development `.env`:

```dotenv
API_BASE_URL=https://16competitive.papamo.dev
MATCHMAKING_WS_URL=wss://16competitive.papamo.dev/matchmaking/ws
# Optional; otherwise inherited from .env:
# DISCORD_CLIENT_ID=123456789012345678
# DISCORD_LARGE_IMAGE_KEY=logo
```

Localhost and insecure endpoints are rejected before tagging. The packaged
backend target and helper signatures/approval are checked again during packaging.
Changing build settings invalidates a cached desktop artifact set.

## Local signing and publication

`release:local` builds, signs, registers backend approval, and publishes through
the GitHub CLI on the host. It does not dispatch GitHub Actions. Hosted
`npm run release` continues to use protected CI.

Local credentials are stored outside Git in
`~/.config/16competitive-release/credentials.json`, on Linux with mode `0600` and a `0700`
parent directory. It contains `privateKeyPath`, `registryUrl` (HTTPS origin), and
`publisherToken`. The referenced Ed25519 key must also be a regular owner-only
file (`0600`) and must match `helper-release.json`'s pinned public key. Never put
these credentials in the client `.env`, source archives, VM or containers.
The existing signing key is referenced by `privateKeyPath` in the protected credentials file.
Protect and back up that key securely; GitHub secrets cannot be downloaded later.

Credential checks run before tags or builds. After exact source/artifact hash
verification, the host signs helper manifests, verifies the resulting signatures,
uploads them to the draft, registers the approved hashes with the backend, and
only then publishes the helper. Desktop packaging still verifies both helper
signatures and backend approval. Desktop files and updater metadata are likewise
verified before publishing directly with the GitHub CLI. Native web-helper update
envelopes are signed separately with the same pinned key and a dedicated
signature context; both platform envelopes are uploaded with the helper binaries.
Signing does not disable
any runtime verification or backend trust gate.

Local signing material stays outside the original artifact cache. Failed helper
publication retains the cache and draft for retry; published assets are never
overwritten. No Actions billing allowance is needed for local releases.

The Linux tool images are built when they are missing. Rebuild them yourself after
Dockerfile changes:

```sh
docker build -t 16c-release-helper-x64 -f scripts/local-release/Dockerfile.helper-x64 scripts/local-release
docker build -t 16c-release-helper-arm64 -f scripts/local-release/Dockerfile.helper-arm64 scripts/local-release
docker build -t 16c-release-desktop -f scripts/local-release/Dockerfile.desktop scripts/local-release
```

Helper commits marked `[local-release]` skip duplicate hosted push verification; the local command runs the Rust and C++ handoff tests itself. Ordinary commits and pull requests retain their hosted verification.

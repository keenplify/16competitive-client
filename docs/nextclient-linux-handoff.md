# Handoff: test the managed NextClient on Fedora

Written 2026-12-11 on the Windows dev machine for the agent continuing on the owner's Fedora install. Read `AGENTS.md` in this repository first; its rules apply to everything below.

## Goal

Find out whether the native Linux build of the NextClient fork installs and starts on this Fedora machine through the launcher's new Linux install code. This is the first time that code runs on Linux. Report what happened; fix what is broken in the install code; do not go further than that without the owner asking.

## Background

- The launcher's managed NextClient is now the owner's fork, `keenplify/pNextClient`, instead of the official NextClient bundle. The fork's GitHub releases are the update channel. The first release is `2.6.0-16c.1`.
- Windows: stock `steam_legacy` game files (a `.tar.zst` on the regional download servers, described by `resources/nextclient/distribution.json`) plus the fork's Windows release zip laid over them. Verified on Windows on 2026-12-11: fresh install, update, and the game starting on de_dust2.
- Linux: there is no hosted Linux base archive. The install copies Steam's own native Linux Half-Life folder aside and lays the fork's Linux release (`NextClient-<tag>-linux.tar.gz`) over the copy. Steam's folder is only read. The fork's README says not to install NextClient inside Steam's folder (VAC risk), which is why the copy exists.
- All of this is in commit `3d79087d` on `main`.

## What is verified and what is not

Verified on Windows only:

- `scripts/nextclient-linux.test.mjs` passes (fake Steam folder, fake release archive).
- The real `NextClient-2.6.0-16c.1-linux.tar.gz` layout unpacks through `extractGameTar` (859 entries).
- GitHub's release API returns a `digest` for the Linux archive; the install verifies the download against it.

Never run on Linux:

- `installLinuxNextClient` and `updateLinuxNextClient` against a real Steam folder.
- Executable bits after extraction and after copying (`nextclient.sh`, `cstrike.exe`, and `hl_linux`, `hl.sh` from Steam).
- The game starting through `nextclient.sh`.

## Requirements on the machine

From the fork's README:

- Steam installed and running, with Half-Life and Counter-Strike installed as the **native Linux** version on the `steam_legacy - Pre-25th Anniversary Build` beta branch. The game folder must contain `hw.so` and `hl_linux`.
- 32-bit glibc **2.43 or newer** and 32-bit `libstdc++` with `GLIBCXX_3.4.32` or newer. Check with `rpm -q glibc glibc.i686 libstdc++.i686`. If glibc is older the game will not start; that is a constraint of the fork's CI build, not of the launcher. Report it and stop.
- 32-bit SDL2 and OpenGL drivers.

```bash
sudo dnf install glibc.i686 libstdc++.i686 libgcc.i686 SDL2.i686
```

Ask the owner before installing packages or changing the Steam beta branch.

## Steps

1. Update the checkout and dependencies.

   ```bash
   git pull
   npm ci
   ```

2. Run the unit tests that cover this change. They should all pass on Linux too.

   ```bash
   node --experimental-strip-types --experimental-vm-modules --test scripts/nextclient-linux.test.mjs scripts/game-tar-archive.test.mjs scripts/nextclient-fork-release.test.mjs scripts/nextclient-archive.test.mjs
   ```

3. Run the setup script.

   ```bash
   node scripts/nextclient-linux-setup.mjs
   ```

   It looks for Steam's Half-Life folder in the usual places (`~/.steam/steam`, `~/.local/share/Steam`, Flatpak, Snap). If it reports the folder was not found, pass it: `node scripts/nextclient-linux-setup.mjs "/path/to/steamapps/common/Half-Life"`. A second argument overrides the storage folder, which defaults to `~/.config/16competitive-client/games/nextclient`.

   Expected output: the Steam path, the phases `checking_source`, `downloading`, `extracting`, then `Release check: current`, then a `nextclient.sh` command line.

4. Check the result before starting the game.

   - The install folder contains `nextclient.sh`, `cstrike.exe`, `hw.so`, `nitro_api2.dll`, `cstrike/cl_dlls/client_mini.dll` and `.16competitive-nextclient-fork.json` naming tag `2.6.0-16c.1`.
   - `nextclient.sh`, `cstrike.exe` and `hl_linux` are executable.
   - There is no `config.cfg` anywhere in the folder: `find <folder> -iname config.cfg` prints nothing. Do not open or create one.

5. With Steam running, start the game with the printed command, adding `-windowed +map de_dust2` if useful. The owner will be at the machine; let them look at the window. Success is the map loading. If the process exits, capture its terminal output.

6. Run the setup script a second time. It must report `Release check: current` and change nothing.

## If something fails

- **"No Linux NextClient release is available yet."** The release lookup returned no Linux archive. Check `https://api.github.com/repos/keenplify/pNextClient/releases/latest`: the `-linux.tar.gz` asset must carry a `digest`. The parser is `parseForkRelease` in `src/main/game/nextclient-fork-release.ts`.
- **"Unsafe game archive entry."** `extractGameTar` in `src/main/game/managed-game-archive.ts` rejected a tar entry. It accepts plain files and directories only, in ustar or GNU layout. Find the entry before loosening anything; do not accept links.
- **"This is not a native Linux Half-Life folder with Counter-Strike."** The folder lacks `hw.so`, `hl_linux` or `cstrike/liblist.gam`: Steam has the Windows depot (Proton) or the wrong branch.
- **Missing files after the copy.** `copySteamGame` in `src/main/game/nextclient-linux.ts` skips symbolic links and special files, and skips names matching its `skippedNames` and `skippedPaths` patterns. If Steam's folder uses links for real game content, say so; that is a design decision for the owner, not a quick fix.
- **Permission denied starting the game.** An executable bit was lost; see `keepExecutable` in `extractGameTar` and `applyForkFiles` in `src/main/game/nextclient-archive.ts` (it copies with `copyFile`, which keeps the mode).
- **`GLIBC_2.43 not found` or a missing `.so`.** A machine requirement, see above.

Give the owner the exact error text and the command that produced it.

## Limits to keep

- Never read, write, create, copy, back up or delete `config.cfg`, in any folder, by any tool.
- Do not write into Steam's game folder.
- Do not cut a launcher release. `main` now carries this change, and a release would move every new managed install to the fork before the helper ships its bridge for it.
- Do not build or release `pNextClient` or the helper, and do not start GitHub Actions runs, unless the owner asks.
- Commit and push only when the owner asks. No AI attribution in commits.
- Do not claim VAC or anti-cheat compatibility.

## What is not built yet

Say this plainly if the owner asks why the launcher does not show it:

- The launcher UI and the match launch flow do not know about a Linux NextClient. `installManagedNextClient` and `updateManagedNextClient` in `src/main/game/nextclient-installer.ts` return early or throw on non-Windows platforms. Wiring Linux in means detection, an install action with progress and translated messages, and launching through `nextclient.sh` from the game adapter. Do that only after the steps above succeed and the owner asks.
- The helper's fork bridge is not released. The helper repository (`../16competitive-helper`) has the fork variant and the release pairing as uncommitted changes on the Windows machine; they are not on GitHub. Until a helper release carries `nextClientForkModule`, the launcher installs no bridge on a fork build and the game runs without the native HUD.
- A public standalone installer was discussed and is undecided.

## Files

| File | Role |
|---|---|
| `src/main/game/nextclient-linux.ts` | Linux install and update |
| `src/main/game/nextclient-fork-release.ts` | Latest fork release lookup, validation, download |
| `src/main/game/managed-game-archive.ts` | Zip and tar extraction with entry checks |
| `src/main/game/nextclient-archive.ts` | Windows install and update, `applyForkFiles` |
| `src/main/game/competitive-nextclient.ts` | Installed-release record (`.16competitive-nextclient-fork.json`) |
| `src/main/game/windows-nextclient-installation.ts` | Bridge choice by installed `client_mini.dll` (Windows) |
| `scripts/nextclient-linux-setup.mjs` | The script used above |
| `scripts/package-goldsrc-base.mjs` | Builds the Windows base archive from a Steam folder |

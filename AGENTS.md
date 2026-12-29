# AGENTS.md

## Project Overview

This repository contains the desktop client / launcher for **1.6 Competitive**, a modern competitive matchmaking platform for classic Counter-Strike / GoldSrc.

The client is built with Electron and TypeScript.

Primary target:

- Counter-Strike 1.6
- Windows
- Linux

Future compatibility may include:

- Counter-Strike 1.3
- Counter-Strike 1.5
- other GoldSrc-era variants where practical

The Electron app should remain a launcher and user interface, not the source of truth for competitive data.

The backend is authoritative for:

- player identity
- MMR / Elo
- match results
- inventory ownership
- bans
- matchmaking
- server assignment
- entitlement checks

The desktop client must be treated as untrusted.

The backend repository is available at `../16competitive`. Inspect its implementation when needed to verify API contracts, authentication behavior, WebSocket events, matchmaking flows, validation rules, and other authoritative backend logic. Do not guess backend behavior when it can be confirmed there.

---

## Core Responsibilities

The Electron client should provide:

- authentication UI
- matchmaking queue UI
- live queue status
- match-found flow
- server connection details
- player profile UI
- match history UI
- leaderboard UI
- inventory / skin selection
- asset manifest handling
- skin/model downloading
- local asset caching
- hash verification
- Counter-Strike installation detection
- game/version selection
- launching the correct Counter-Strike executable
- connecting the player to the assigned match server
- client update flow
- user settings
- basic diagnostic logging

Do not move trusted competitive logic into the client.

---

## Non-Goals

Do not implement these in the Electron app unless explicitly requested:

- authoritative MMR calculations
- authoritative match result submission
- authoritative skin ownership
- authoritative ban logic
- authoritative anti-cheat verdicts
- server provisioning
- raw PostgreSQL access
- direct manipulation of backend state
- custom kernel anti-cheat
- DLL injection
- process memory manipulation
- invasive runtime hooks

Avoid invasive game modification if normal files, launch arguments, AMXX/ReHLDS behavior, or backend-controlled game-server logic can accomplish the goal.

---

## Preferred Stack

Use:

- Electron
- TypeScript
- React
- Vite
- Tailwind CSS
- `tailwind-merge` (`twMerge`) for component class composition
- Zustand for renderer state management
- WebSocket connection to backend
- HTTPS REST API for normal requests

Keep shared contracts and non-UI domain logic framework-agnostic where practical.

Do not introduce additional languages into the launcher without a concrete reason.

---

## Process Architecture

Use normal Electron separation:

```text
Renderer
   ↓
Preload
   ↓
IPC
   ↓
Main Process
   ↓
Filesystem / OS / Game Launching
```

The renderer must not have unrestricted Node.js access.

Recommended defaults:

```text
contextIsolation: true
nodeIntegration: false
sandbox: true where practical
```

Expose only narrow, typed APIs through preload.

Do not expose:

```text
require()
fs
child_process
shell execution
arbitrary filesystem access
```

directly to renderer code.

---

## Security Rules

Treat all renderer data as untrusted.

Treat all server responses as untrusted until validated.

Treat all local files as potentially modified.

Required principles:

- validate IPC payloads
- validate backend responses
- validate asset manifests
- verify asset hashes before use
- never interpolate arbitrary values into shell commands
- prefer `spawn()` / argument arrays over shell strings
- do not use `exec()` when `spawn()` is sufficient
- never expose backend secrets in the desktop app
- never store database credentials locally
- never store server-side signing secrets locally
- do not trust client-reported ownership
- do not trust client-reported match results
- do not trust client-reported rank/MMR
- do not permit arbitrary path traversal from manifests
- constrain downloaded files to approved game asset directories
- use HTTPS/WSS in production

If launch arguments contain user-controlled values, validate them before passing them to the game process.

---

## Authentication

The client may:

- authenticate the user
- securely store a refresh/session token
- refresh sessions
- display the current account
- log out

Prefer OS-native secure credential storage where practical.

Do not store sensitive tokens in:

```text
localStorage
plain JSON files
renderer-accessible config
```

The renderer should receive only the minimum session state it needs.

---

## Backend Communication

The backend is expected to use ElysiaJS / Bun.

Refer to `../16competitive` for the current backend implementation and contracts when integrating or debugging client behavior.

Use:

- REST/HTTP for normal CRUD-style operations
- WebSockets for live matchmaking / queue / match state updates

Example live events:

```text
queue.joined
queue.updated
queue.left
match.found
match.preparing
match.assets_ready
match.server_ready
match.connect
match.cancelled
match.finished
profile.updated
```

Keep WebSocket event contracts typed.

Prefer shared TypeScript types if the backend and client are maintained together.

Do not couple UI code directly to raw socket messages.

Use a client/service layer.

### Regional API routing

Route player-facing REST requests and matchmaking WebSockets through the selected
regional API when it is available. This includes the map catalog used by the
map selection screen; choosing Warsaw must not send that request to the
Singapore API merely because Singapore is the configured bootstrap origin.

When there is no explicit usable selection, connect to the nearest available
regional server based on measured latency. If the selected or nearest server
is unavailable, probe the other regional servers and fall back to the nearest
healthy one. Use Singapore only when it is itself the nearest available server
or the remaining healthy fallback. Keep bootstrap discovery separate from the
endpoint chosen for normal player requests.

---

## Matchmaking UX

Initial population may be small.

The UI should support one simple queue first.

Preferred flow:

```text
PLAY
  ↓
Join Queue
  ↓
7 / 10 Players
  ↓
Match Found
  ↓
Preparing Assets
  ↓
Server Ready
  ↓
Connect
```

Do not create lots of rank queues or game modes before the backend actually supports them.

If warmup/DM integration is added later, the client may show:

```text
Queued: 8 / 10
Warmup server available
[Join Warmup]
```

Do not imply exact queue-time estimates unless the backend actually calculates them.

---

## Match Found Flow

When a match is created:

1. Receive match ID.
2. Receive the game/version required.
3. Receive asset manifest.
4. Check local cache.
5. Download missing assets.
6. Verify hashes.
7. Wait for server readiness.
8. Receive server address / connection command.
9. Launch correct game/version.
10. Connect player.
11. Keep match state visible in the launcher.

Do not launch the game before required assets are verified.

---

## Game Compatibility Layer

Do not hardcode Counter-Strike 1.6 behavior throughout the app.

Use a game adapter abstraction.

Example:

```text
GameAdapter
├── cs16
├── cs15
├── cs13
└── future GoldSrc variants
```

A client game adapter may handle:

- installation detection
- executable location
- game directory
- supported launch arguments
- connect command
- asset destination paths
- config paths
- protocol quirks
- version display
- supported launcher features

Suggested interface concept:

```ts
interface GameAdapter {
  id: string
  displayName: string

  detectInstallations(): Promise<GameInstallation[]>
  validateInstallation(path: string): Promise<ValidationResult>
  getAssetRoot(installation: GameInstallation): string
  buildLaunchArgs(options: LaunchOptions): string[]
  launch(options: LaunchOptions): Promise<LaunchResult>
}
```

Do not assume CS 1.3 and CS 1.6 use identical:

- executable names
- folders
- launch flags
- authentication
- Steam integration
- model behavior
- protocol versions

Keep compatibility isolated.

---

## Installation Detection

Support manual selection even if automatic detection exists.

Potential locations may differ across:

- Steam on Windows
- Steam on Linux
- native Linux installations
- Wine/Proton environments
- older manually installed Counter-Strike versions

Do not silently modify arbitrary discovered installations.

The user should be able to:

- see detected installations
- select preferred installation
- browse manually
- revalidate installation
- choose game version

Store normalized installation metadata.

---

## Linux Support

Linux compatibility is a first-class requirement.

Do not assume:

```text
C:\Program Files
.exe-only behavior
Windows registry
backslash paths
Windows-only shell commands
```

Use Node/Electron path APIs.

Prefer platform-neutral filesystem logic.

Any Windows-specific implementation must have:

- an explicit platform guard
- a Linux counterpart where feasible
- clear documentation

Test:

```text
process.platform === "win32"
process.platform === "linux"
```

Do not make Windows the hidden default architecture.

---

## Asset System

The client manages cosmetic assets before connecting to a match.

The intended backend flow is:

```text
10 matched players
       ↓
backend determines required skins
       ↓
backend sends deduplicated manifest
       ↓
client checks cache
       ↓
downloads missing files
       ↓
verifies hashes
       ↓
places assets in approved game paths
       ↓
game launches
```

The client does not decide which paid/premium skin a player owns.

The backend decides entitlements.

---

## Asset Manifest

A manifest should contain enough information to safely fetch and verify files.

Example concept:

```json
{
  "matchId": "12345",
  "game": "cs16",
  "assets": [
    {
      "id": "ak47-neon-v3",
      "path": "models/1.6competitive/ak47/neon_01/v.mdl",
      "url": "https://cdn.example.com/...",
      "sha256": "..."
    }
  ]
}
```

Required validation:

- path is relative
- path contains no traversal
- destination is inside approved root
- URL uses an approved protocol
- hash format is valid
- duplicate destinations are rejected
- unexpected file types may be rejected

Do not trust manifest paths blindly.

---

## Asset Paths

Prefer unique custom paths.

Example:

```text
models/1.6competitive/ak47/neon_01/v.mdl
models/1.6competitive/ak47/neon_01/p.mdl
models/1.6competitive/ak47/neon_01/w.mdl
```

Do not overwrite Valve default models such as:

```text
models/v_ak47.mdl
```

unless explicitly required and reviewed.

Unique paths make:

- cache management easier
- versioning safer
- rollback easier
- multiple skins coexist
- cleanup easier

---

## Asset Versioning

Use immutable/versioned assets.

Prefer:

```text
skin-id + version
```

or content-addressed paths.

Example:

```text
models/1.6competitive/ak47/184_v3/v.mdl
```

or:

```text
models/1.6competitive/ak47/184_a8f3c2/v.mdl
```

If content changes, use a new version/path.

Do not mutate an existing cached asset in place without changing its version/hash.

---

## Download Modes

Support these eventually:

### Smart

Default.

- download player's equipped skins early
- download required match assets
- keep cache
- reuse assets from previous matches

### Match Only

- download only assets required for the current match

### Full Collection

- download all currently available cosmetics

Do not download the full catalog by default.

---

## Download Manager

The download manager should support:

- bounded concurrency
- cancellation
- retries
- timeout handling
- progress reporting
- checksum verification
- atomic writes
- resume where practical
- cleanup of partial files

Preferred write flow:

```text
download.tmp
    ↓
verify SHA-256
    ↓
rename atomically
    ↓
asset ready
```

Never mark an asset ready before hash verification succeeds.

---

## Asset Cache

Keep cache metadata separate from game state.

Potential metadata:

```text
asset_id
version
sha256
local_path
size
last_used_at
verified_at
```

Do not re-hash every asset on every UI render.

Hash when:

- first downloaded
- file metadata unexpectedly changes
- manifest version changes
- integrity check is explicitly requested

---

## Counter-Strike config.cfg rule

`config.cfg` is user-owned and strictly out of bounds.

Agents and application code must never read, write, create, replace, append to, rename, delete, repair, seed, back up, restore, or otherwise manipulate `config.cfg`. Do not add exceptions for first launch, missing bindings, matchmaking identity, voice controls, recovery, migration, or compatibility work.

Use launcher-owned files such as `16competitive_match.cfg`, process arguments, or isolated native/server mechanisms instead. A fix that requires touching `config.cfg` is not an acceptable fix in this repository.

One exception (owner decision, December 15, 2026): when a community turns on `unlockGameConfig`, the launcher (`src/main/game/config-unlock.ts`) and the web helper (`web-helper/src/config_unlock.rs`) clear the read-only attribute of an existing `config.cfg` before a game starts, because that community's installer ships the file read-only. Only the attribute changes. The file is still never opened, read, written, created, renamed or deleted, and a link is left alone. Do not widen this exception.

## Counter-Strike 1.3 menu fix on Windows (DxWnd)

Owner decision on December 14, 2026: on Windows the launcher runs the bundled DxWnd v2.06.16 beside Counter-Strike 1.3, because on Windows 11 the game shows a black screen when its menu opens. DxWnd loads its DLL into `hl.exe`; this is an explicit, owner-requested exception to the rule against injection and hooks, for this game and platform only. Do not extend it to CS 1.6 or other platforms.

DxWnd hooks the game by its executable path, so the game is still spawned the usual way. Never put launch arguments, the server address, a password or a token in DxWnd's profile. Both files are pinned by SHA-256 in `src/main/game/cs13-display-fix.ts` and run only from a verified copy in the launcher's own data folder. The fix is optional: if it cannot start, the game starts without it. DxWnd is GPL-3.0; keep `resources/dxwnd/README.md` and the licence text with the files.

The profile is the player's to change: Settings opens DxWnd's own window on it (Edit DxWnd profile) and can reset it. Once a player has opened it, never rewrite their settings; only keep its target pointing at the game. The launcher's own profile is the one exported from a working setup and must not add stretch, window or renderer options. Do not force a resolution or window mode for CS 1.3 on Windows: stretching through DxWnd broke the menu and renamed copies of `hl.exe` crash.

The web helper runs the same fix for browser matches (`web-helper/src/cs13_menu_fix.rs`, files embedded and pinned). Keep its profile and rules equal to the launcher's. On the web, offer the Settings buttons only when the web helper is installed on Windows. Do not name the tool in interface text.

## Game Launching

Use the Electron main process for launching Counter-Strike.

Prefer process spawning with argument arrays.

Example concept:

```ts
spawn(executable, args, {
  cwd: gameDirectory,
  detached: false
})
```

Avoid:

```ts
exec(`${executable} ${userControlledArgs}`)
```

Do not use shell execution unless technically required.

Support connecting through appropriate game launch parameters or commands.

Game/version-specific launch behavior belongs in the game adapter.

---

## Match Connection

The backend decides:

- server IP
- server port
- match ID
- authentication token/password if used

The client only:

- receives it
- validates format
- launches/connects

Do not allow a match server to alter permanent account state through the launcher.

### Steam-safe game connection credentials

- Newly generated CS 1.6 server passwords and manual-token random bodies must use
  only ASCII `A-Z`, `a-z`, and `0-9`. The required `m_` manual-token prefix is safe.
  This rule applies to game connection credentials, not user account passwords.
- Steam GoldSrc's startup parser treats `+` and `-` as command separators even
  inside quoted values. URL encoding or quoting does not make these symbols safe.
- The backend generates these credentials. Never strip, replace, or regenerate
  characters in a received password/token in the client. Preserve compatibility
  with existing live credentials; use the console/local-launcher fallback when
  Steam cannot pass them intact.
- Keep cryptographic randomness and at least 128 bits of entropy within GoldSrc's
  small userinfo budget; the current format uses 22 random base62 characters.
- Cover the actual GoldSrc separator behavior in launch regression tests, including
  hyphenated legacy credentials. Do not model parsing with `split('+')` alone.

---

## Client State

Separate:

```text
server state
local UI state
local machine state
```

Examples:

### Server state

- profile
- MMR
- inventory
- queue
- match
- match history

### Local UI state

- selected tab
- modal visibility
- theme
- download panel visibility

### Local machine state

- game installation path
- download cache
- launcher settings
- asset metadata

Do not mix these into one giant store.

Use Zustand for renderer state management. Prioritize placing application and feature state in Zustand rather than embedding it in React components. Prefer small, domain-focused stores or slices with typed state and actions. Keep server state, local UI state, and local machine state logically separated rather than placing everything in one global Zustand store.

Components should be stateless and driven by typed props and store selectors by default. Use component-local React state only when the state is genuinely local, short-lived, and not needed by sibling components, other features, persistence, or application workflows. Examples include temporary input composition, focus state, and isolated open/closed presentation state.

---

## Suggested Renderer Areas

Potential application sections:

```text
Home
Play
Match
Inventory
Profile
Leaderboard
Match History
Reports
Settings
Downloads
```

For MVP, prioritize:

```text
Play
Match Found
Downloads
Profile
Settings
```

Do not build the entire product navigation before the core flow works.

---

## UI Philosophy

This should feel like a modern competitive launcher around classic Counter-Strike.

Keep UI:

- fast
- simple
- keyboard-friendly
- low-friction
- clear about current state

Important states must be obvious:

```text
Offline
Connected
Queued
Match Found
Downloading
Ready
Launching
In Match
Reconnect Available
```

Avoid UI that makes the player wonder whether the launcher is frozen.

### Store purchase confirmation

Every paid store purchase must use the shared `PurchaseConfirmModal`, including purchases started from a card, preview, or inventory screen. Show the item, selected currency, total price and player balance. Only the final Purchase button may submit checkout. Opening, choosing a currency, dismissing or cancelling the dialog must never spend currency. This includes case and key bundles.

### Square corners

The user prefers square corners throughout this app. Use `border-radius: 0`
or `rounded-none` for cards, panels, dialogs, toasts, buttons, inputs, and their
interactive states. Do not add rounded corners or pill-shaped controls during
UI polish unless the user explicitly requests them. Keep naturally circular
elements, such as avatars or status dots, when their shape serves a clear purpose.
This project preference takes precedence over generic design-skill radius guidance.

One exception (owner decision, December 29, 2026): ghost buttons get slightly rounded
edges while the hover spotlight border (`src/renderer/src/button-spotlight.ts`) is on
them. The spotlight covers buttons and text fields in every theme except VGUI.

### VGUI dialog close controls

VGUI dialogs must have exactly one close control. `ModalDialog` already supplies
the VGUI title-bar close button when `vguiTitlebar` is enabled. Do not add another
X, Close, or Cancel button that only dismisses the same dialog inside its content.
If a dialog supplies its own window header, set `vguiTitlebar={false}` and provide
one close control there. For non-VGUI themes, show a content close button only
when the shared dialog does not supply one. Check the rendered dialog in VGUI
and non-VGUI themes before considering a new or changed popup complete.

### Internationalization

Always internationalize user-facing text when adding or changing UI. Include labels,
descriptions, placeholders, tooltips, accessibility names, loading states, notices,
and actionable errors in every supported language. Use the existing renderer i18n
catalogs and patterns; do not leave new English-only strings behind in Settings,
matchmaking, or other screens. Keep technical identifiers, file paths, and game
commands untranslated.

### User-action promise feedback

Every promise initiated by a user action must show toast feedback: a pending/processing
toast while it runs, followed by a success toast when it completes or an error/declined
toast when it is rejected, denied, or fails. Update the same toast where practical;
never leave a pending toast unresolved. Explain actionable failure/decline reasons,
internationalize every toast in all supported languages, and keep page layout stable.
This applies to new and changed user actions, including context-menu actions.

### Layout Stability

Prevent cumulative layout shift (CLS) in all renderer changes. Loading, pending, success, and error states must preserve the geometry of controls and surrounding content wherever practical.

- Replace an icon with a spinner inside the same fixed-size button; keep icon and spinner dimensions equal.
- Reserve space for content that arrives asynchronously, or use a fixed-size skeleton or overlay.
- Do not insert status text, banners, or validation messages above existing content if that pushes the page around. Use reserved space or an overlay when feedback is needed.
- Keep button width stable when labels or pending states change.
- Check the affected screen at the start and end of async actions, including errors, before considering UI work complete.

### Component Architecture

Build the renderer from reusable React components instead of repeatedly assembling bare Tailwind markup inside pages and feature screens.

Required principles:

- Prefer an existing shared component before creating feature-local Tailwind markup.
- Extract repeated UI patterns into reusable components with clear, typed props.
- Keep page and feature components focused on composition, state, and behavior.
- Reusable components must accept a `className` prop when their styling may need to be extended.
- Reusable components must merge their default classes with caller-provided classes using `twMerge` by default.
- Caller-provided classes should be able to override conflicting default Tailwind classes.
- Use variants or typed props for supported visual and behavioral differences instead of duplicating components.
- Preserve accessibility semantics, keyboard behavior, and focus states in shared components.

Example:

```tsx
import { twMerge } from 'tailwind-merge'

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>

export function Button({ className, ...props }: ButtonProps) {
  return (
    <button
      className={twMerge('inline-flex items-center justify-center rounded-none px-4 py-2', className)}
      {...props}
    />
  )
}
```

Avoid copying long Tailwind class lists across screens. One-off layout markup is acceptable when it is genuinely specific to that screen and is not a reusable UI primitive or pattern.

---

## Error Handling

Errors should be actionable.

Bad:

```text
Something went wrong.
```

Better:

```text
Counter-Strike 1.6 installation was not found.

[Choose Installation]
[Retry Detection]
```

Or:

```text
Could not verify 2 required match assets.

[Retry Downloads]
[Open Diagnostics]
```

Log detailed technical information separately from friendly UI messages.

---

## Logging

Keep local diagnostic logs for:

- app startup
- backend connection
- WebSocket reconnects
- installation detection
- downloads
- hash failures
- game launch
- process exit
- IPC failures

Do not log:

- authentication secrets
- refresh tokens
- passwords
- private backend credentials

Provide an easy way for users to locate or export logs later.

---

## Reconnect Behavior

The app should gracefully handle:

- backend reconnect
- WebSocket reconnect
- temporary internet loss
- launcher restart
- game crash
- match server not ready
- match server crash

If a live match exists for the current user, the launcher should be able to restore the relevant match state after restart.

Eventually provide:

```text
MATCH IN PROGRESS

[Reconnect]
```

Do not rely only on in-memory state.

---

## Updates

Eventually support launcher self-updates.

Keep launcher updates separate from cosmetic asset updates.

Conceptually:

```text
Launcher Update
Game Asset Update
Match Asset Download
```

These are different systems.

Do not block entering the app for non-critical cosmetic catalog updates.

---

## Anti-Cheat

The initial architecture favors server-side anti-cheat and HLTV/manual review.

Do not implement invasive client anti-cheat unless explicitly requested.

The launcher may eventually assist with low-risk integrity checks, such as:

- verifying known launcher-managed assets
- validating selected game installation
- detecting obvious unsupported configurations

Do not pretend client-side checks are authoritative.

A modified client can lie.

## Native Cosmetic Module (Verified Prototype)

### Persistent CS 1.6 installation and session shutdown

Owner decision on November 6, 2026: remove automatic cosmetic DLL/module
restoration for CS 1.6, including Steam and non-Steam. Keep verified original
backups and installation journals for explicit maintenance. Do not arm recovery
guardians, restore DLLs after each game, remove installed modules, or force a
standalone restore-and-restart. Reuse/update only hash-journaled installed files;
preserve unknown player changes. Older interrupted updates must fail closed.

Session shutdown still stops and joins workers and removes temporary credentials,
feed files, session tickets and heartbeats. Managed ownership uses a random
per-launch ID with fixed two-hour expiry; heartbeats never extend it. Features
require a live lease and the assigned endpoint and stay inactive outside that
session. Persistence never grants cosmetic ownership or an anti-cheat exemption.

One exception (owner decision, December 28, 2026): new NextClient versions no
longer block setup or matches. The web helper asks the backend about a version it
does not know (`web-helper/src/hud_builds.rs`), one successful join approves it for
everyone, and a failed one puts NextClient's own `client_mini.dll` back from the
verified backup and plays without our HUD. A Steam update that replaced `client.dll`
is taken over only with Valve's valid signature and every function our module needs;
otherwise it is left alone. Only our own signature-checked files are ever installed.

The separate CS 1.3/WON adapter retains its existing restoration lifecycle. Do
not change its engine-patching behavior as part of CS 1.6 persistence work.

Keep the Settings anti-cheat notice in every supported language. Do not claim
VAC or third-party anti-cheat compatibility. `config.cfg` stays strictly out of
bounds. Signed-bundle approval and exact DLL/hash checks remain mandatory.

### Prototype background

In-game enhancements must remain practical on low-end integrated graphics and
CPUs. Filter teammate eligibility before OpenGL queries, deduplicate projection
per player/frame, and cache roster parsing and text preparation. Do not continuously
paint/encode the offscreen scoreboard while Tab is closed. Watchdogs must distinguish
an idle renderer from a pending frame that failed to arrive. Preserve freshness and
authorization gates when reducing polling; do not claim FPS gains without measurement.

HUD file reads, image decoding, glyph rasterization, and local HUD-file writes
belong on the owned input worker, never the game draw callback. Keep its handoff
bounded to the latest snapshot, preserve absolute lease/feed/image expiry, and
join it before native-module unload (never from DllMain). Player pings must keep
their team/session gates, eight-second expiry, and offscreen edge indicators.
Lightweight HUD must retain tactical information and use translated settings.

The private sibling repository `../16competitive-helper` contains an optional Rust
cosmetic module under `cosmetic-module/` plus the `--skin-probe` helper workflow.
Do not recreate this work in C or add it to the public Electron repository.

Verified on native Linux x86 Counter-Strike 1.6 / GoldSrc build 10211:

- a version 10 `IDST` viewmodel placed at a new path after the map has loaded can be
  loaded and rendered without being present in the server's precache table;
- a real custom knife model was switched off and on during the same running game;
- the server-owned entity model index remained unchanged during local rendering;
- the game remained stable while switching between the stock and custom knife.

This is a development proof, not production cosmetic delivery. Current verified
scope is the local player's first-person knife on native Linux. It does not yet
prove Windows support, firearms, other-player models, dropped/world models, map
transitions, repeated loading of different model files, signed asset authorization,
or a production anti-cheat allowlist. Keep the anti-cheat scanner separate and do
not grant broad renderer or injected-module exemptions.

For launcher users, this approach can eventually remove the server precache limit
for local first-person viewmodels. Web users must continue to receive only models
already precached by the active server/map, with the normal stock model as fallback.
Read `../16competitive-helper/cosmetic-module/README.md` before extending it.

FFA first-to-90 work was deliberately paused and stored in Git stash with message
`wip: FFA first-to-90 paused for cosmetic module research`. Inspect the stash before
resuming that feature; do not assume those changes were discarded.

---

## Public posts

Write community updates and captions in the user's voice. Use short sentences,
natural contractions, and specific details from players. Never use em dashes in
public posts. Skip stock phrases. Summarize player feedback in public and keep
the original messages private.

## Privacy

Issue reports include recent native HUD-callback FPS when available: average FPS,
slowest frame, sample duration/age, and the session HUD mode. Sampling uses bounded
counters with worker-only file output, no per-frame disk IO or network traffic.
The launcher retains up to three session samples in memory for at most ten minutes
of report eligibility, scoped to the account and match. Missing samples must be
reported as unavailable, never zero or launcher-renderer FPS. Only submitted
issue reports upload these diagnostics. Loading/suspension gaps over one second
are excluded; describe this as a game HUD-cadence estimate, not GPU timing.

The web helper also reports by itself when its game closes (owner decision, December 27,
2026), so a drop can be explained without the player filing a report. It sends only
fixed codes and numbers: outcome, exit code, seconds played, game, platform and which
known connection messages the console showed. Never send console text, chat, names,
addresses or paths this way. The backend keeps it only while that match is being played.

Avoid collecting unnecessary machine information.

If telemetry is added:

- document what is collected
- collect only what is needed
- avoid invasive process scanning by default
- avoid uploading arbitrary local files
- avoid hidden monitoring

Linux users and technically experienced users should be able to understand what the launcher is doing.

---

## Portfolio Goal

The client should demonstrate:

- Electron architecture
- secure preload/IPC design
- TypeScript
- WebSockets
- real-time matchmaking state
- cross-platform filesystem handling
- asset manifests
- content hashing
- download management
- legacy game integration
- process launching
- compatibility adapters
- robust failure handling

A reliable polished flow is more valuable than many unfinished screens.

---

## MVP Order

Build in roughly this order:

### Phase 1 — Shell

- [ ] Electron app starts
- [ ] Renderer loads
- [ ] Secure preload works
- [ ] Basic routing/layout
- [ ] Settings persistence
- [ ] Backend connectivity status

### Phase 2 — Authentication

- [ ] Login
- [ ] Session restore
- [ ] Logout
- [ ] Secure token storage

### Phase 3 — Game Detection

- [ ] Detect CS 1.6
- [ ] Manual installation selection
- [ ] Validate installation
- [ ] Store preferred installation
- [ ] Add game adapter interface

### Phase 4 — Matchmaking

- [ ] Join queue
- [ ] Leave queue
- [ ] WebSocket status
- [ ] Player count
- [ ] Match found screen
- [ ] Restore queue state after reconnect

### Phase 5 — Asset Pipeline

- [ ] Receive manifest
- [ ] Validate manifest
- [ ] Check cache
- [ ] Download missing files
- [ ] Verify SHA-256
- [ ] Move into approved game path
- [ ] Show progress
- [ ] Handle retry/failure

### Phase 6 — Launch

- [ ] Receive server details
- [ ] Build game-specific launch args
- [ ] Launch CS 1.6
- [ ] Connect to match
- [ ] Track process
- [ ] Detect exit
- [ ] Reconnect button

### Phase 7 — Product UI

- [ ] Player profile
- [ ] MMR/rank
- [ ] Match history
- [ ] Inventory
- [ ] Skin equip
- [ ] Leaderboard

### Phase 8 — Legacy Versions

Only after CS 1.6 works:

- [ ] CS 1.3 adapter research
- [ ] CS 1.3 installation detection
- [ ] CS 1.3 launch flow
- [ ] CS 1.3 asset path verification
- [ ] CS 1.3 backend compatibility
- [ ] CS 1.5 support if desired

Do not let speculative CS 1.3 support block the CS 1.6 MVP.

---

## Suggested Repository Structure

Illustrative only:

```text
src/
  main/
    ipc/
    game/
    downloads/
    auth/
    storage/
    updater/
  preload/
  renderer/
    components/
    pages/
    features/
      auth/
      matchmaking/
      match/
      inventory/
      profile/
      downloads/
      settings/
    services/
    stores/
    hooks/
  shared/
    contracts/
    schemas/
    types/
    constants/

src/main/game/
  adapters/
    cs16/
    cs13/
```

Keep Electron main-process code separate from renderer code.

Keep shared contracts free of Electron-specific imports.

---

## Coding Guidelines

- Use strict TypeScript.
- Prefer small modules.
- Avoid giant IPC handlers.
- Avoid giant React components.
- Prefer reusable shared components over bare, duplicated Tailwind markup.
- Support `className` overrides with `twMerge` by default in reusable components.
- Keep filesystem and process code in the main process.
- Keep display/UI logic in the renderer.
- Keep React components stateless by default; use local state only when it is genuinely isolated and necessary.
- Prioritize Zustand for application and feature state.
- Use typed, domain-focused Zustand stores for renderer state.
- Keep preload APIs narrow.
- Validate IPC with schemas.
- Prefer typed discriminated unions for state machines.
- Avoid `any`.
- Avoid shell commands when Node APIs exist.
- Prefer `path.join()` and platform-safe APIs.
- Add tests for path validation and manifest validation.
- Add tests for game adapter launch arguments.
- Add tests for state transitions where practical.
- Keep user-facing errors readable.
- Keep technical errors in logs.
- Do not silently swallow errors.

---

## State Machines

Use explicit state for important flows.

Example asset preparation:

```text
IDLE
  ↓
CHECKING
  ↓
DOWNLOADING
  ↓
VERIFYING
  ↓
READY
```

Failure states:

```text
FAILED
CANCELLED
```

Example match client state:

```text
IDLE
QUEUED
MATCH_FOUND
PREPARING
SERVER_READY
LAUNCHING
IN_MATCH
FINISHED
CANCELLED
ERROR
```

Avoid managing complex flows with many unrelated booleans.

---

## Agent Instructions

### Native binary analysis skill

For DLL/engine ABI, exported callback, or updater reverse engineering, use the
local [Ghidra skill](/home/keenplify-fedora/.codex/skills/ghidra/SKILL.md)
(on Windows: `C:/Users/keenp/.codex/skills/ghidra/SKILL.md`). It records the
working Windows tool setup and evidence workflow. Verify exact binary hashes
before and after runtime tests; self-updaters can replace the files being tested.

When working in this repository:

1. Treat this repository as the Electron launcher/client for 1.6 Competitive.
2. Keep the backend authoritative.
3. Treat the desktop client as untrusted.
4. Preserve Linux support.
5. Preserve Windows support.
6. Keep game-specific behavior behind adapters.
7. Implement CS 1.6 first.
8. Keep CS 1.3 / CS 1.5 compatibility possible without overengineering it now.
9. Do not add invasive DLL injection, memory hooks, or kernel anti-cheat unless explicitly requested.
10. Prefer normal filesystem assets and launch parameters.
11. Never expose unrestricted Node APIs to the renderer.
12. Keep `contextIsolation` enabled.
13. Keep `nodeIntegration` disabled unless there is an exceptional documented reason.
14. Validate all IPC input.
15. Validate all manifest paths and hashes.
16. Never construct shell commands from untrusted strings.
17. Prefer `spawn(executable, args)` to shell execution.
18. Never trust the launcher to determine ownership, MMR, match outcomes, or bans.
19. Keep asset downloads versioned and hash-verified.
20. Prefer incremental vertical slices over broad unfinished UI.
21. Do not build marketplace/battle-pass complexity before matchmaking + asset preparation + launch works.
22. Do not silently modify Counter-Strike core game files.
23. Use unique custom model paths where possible.
24. Document platform-specific behavior.
25. When adding CS 1.3 or another game version, document verified differences instead of assuming CS 1.6 behavior.
26. Never touch `config.cfg`. Do not read, write, create, replace, append, rename, delete, repair, seed, back up, restore, or otherwise manipulate it.

## Production release source

Commit and push every release input to its repository's GitHub default branch before deploying. For this repository, build and publish from a clean main checkout. Fetch origin and verify that HEAD matches the remote default branch immediately before the build and deployment. Check the deployed revision. Preserve any production changes that the release would overwrite and reconcile them on the default branch first.

Do not leave finished work uncommitted. Commit and push it to main when it is done, and always before anything that includes it is released. Never deploy while `git status` shows modified or untracked files, or while HEAD is behind origin. A shared local checkout may be stale and hold old drafts: start work from a fresh worktree of origin/main, and do not treat a checkout's uncommitted files as the current code.

Owner decision on December 23, 2026: a commit always comes with its push. When work is finished and checked, commit it and push it to the default branch in the same step; never stop at a local commit or wait to be asked for the push. This does not cover releasing or deploying, which still need the owner's go-ahead and the deploy window.

## Agent notes and deploy window

Shared agent notes live in the backend repository at `../16competitive/docs/agent-notes/README.md`. Read that index at the start of every session and write new or changed notes there, not only in a machine-local memory folder. If the backend repository is not checked out beside this one, say so and ask for it before deploying anything.

Deploy to production only between 10:00 and 12:00 Philippine time. Outside that window, commit and push when asked and leave the rollout for the next window, even after an earlier general go-ahead. Only the owner's explicit instruction to deploy a specific change now overrides this.

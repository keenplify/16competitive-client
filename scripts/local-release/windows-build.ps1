param([ValidateSet('helper','desktop')][string]$Kind, [ValidatePattern('^[0-9a-f]{40}$')][string]$Commit, [bool]$BuildWebHelper = $false, [string]$Folder = '', [switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
# The build VM keeps its jobs and caches. On a person's PC the caller names one
# work folder, which it deletes afterwards, and nothing is written outside it.
$base = if ($Folder) { $Folder } else { 'C:\16c-build' }
$root = if ($Folder) { $Folder } else { "C:\16c-build\jobs\$Kind-$Commit" }
$env:Path = "C:\16c-build\tools\node;C:\Program Files\Git\cmd;$env:USERPROFILE\.cargo\bin;$env:Path"
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (!(Test-Path $vswhere)) { throw 'Visual Studio C++ Build Tools are missing' }
# Releases compile with Visual Studio 2022, also on a PC that has a newer one installed.
$vs = & $vswhere -latest -version '[17.0,18.0)' -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'The Visual Studio 2022 C++ toolchain is missing' }
$cmake = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
if (!(Test-Path $cmake)) { throw 'The Visual Studio 2022 CMake component is missing' }
$env:Path = "$(Split-Path $cmake);$(Split-Path $vswhere);$env:Path"
$env:CMAKE_GENERATOR = 'Visual Studio 17 2022'
$env:VCPKG_VISUAL_STUDIO_PATH = $vs
Import-Module (Join-Path $vs 'Common7\Tools\Microsoft.VisualStudio.DevShell.dll')
Enter-VsDevShell -VsInstallPath $vs -SkipAutomaticLocation -DevCmdArguments '-arch=x64 -host_arch=x64'
if ($CheckOnly) {
    foreach ($tool in 'node', 'npm.cmd', 'cargo', 'git', 'cmake', 'cl') { Get-Command $tool | Out-Null }
    Write-Output "Windows build tools ready: $vs, node $(node --version), $(cargo --version)"
    return
}
if (!$Kind -or !$Commit) { throw 'Name the build kind and the commit' }
$env:RUNNER_TEMP = Join-Path $base 't'
New-Item -ItemType Directory -Force $env:RUNNER_TEMP | Out-Null
# Tests and tools leave files in the temp folder, so it goes with the work folder.
if ($Folder) { $env:TEMP = $env:TMP = $env:RUNNER_TEMP }
$source = Join-Path $root 'source'
New-Item -ItemType Directory -Force $source | Out-Null
# Windows tar: the one in Git for Windows reads "C:" as a remote host.
& "$env:SystemRoot\System32\tar.exe" -xf (Join-Path $root 'source.tar') -C $source
if ($LASTEXITCODE -ne 0) { throw 'Source extraction failed' }
Set-Location $source
$dist = Join-Path $root 'artifacts'
if (Test-Path $dist) { Remove-Item -LiteralPath $dist -Recurse -Force }
New-Item -ItemType Directory $dist | Out-Null
function CheckExit { if ($LASTEXITCODE -ne 0) { throw 'Local Windows build command failed' } }
if ($Kind -eq 'helper') {
    # The Xash SDK script stops on a failed step only in PowerShell 7. Fail before the long build.
    if (!(Get-Command pwsh.exe -ErrorAction SilentlyContinue)) { throw 'PowerShell 7 (pwsh) is required to build the helper' }
    $ctest = Join-Path (Split-Path $cmake) 'ctest.exe'
    & $cmake -S nextclient/tests -B target/match-handoff-tests; CheckExit
    & $cmake --build target/match-handoff-tests --config Release; CheckExit
    & $ctest --test-dir target/match-handoff-tests -C Release --output-on-failure; CheckExit
    cargo test --locked; CheckExit
    cargo test --locked -p papamo-cosmetic-module; CheckExit
    cargo build --locked --release --features cosmetic-probe --target x86_64-pc-windows-msvc; CheckExit
    cargo build --locked --release -p papamo-cosmetic-module --target i686-pc-windows-msvc; CheckExit
    # Optional owner-provided game fixture: exact hashes are checked by the test.
    if (Test-Path 'C:\16c-build\won-validation\hw.dll') {
        & .\scripts\test-won-recovery.ps1 -Helper target\x86_64-pc-windows-msvc\release\game-inspector.exe -Module target\i686-pc-windows-msvc\release\papamo_cosmetic_module.dll -GameRoot 'C:\16c-build\won-validation'
    }
    $env:VCPKG_DEFAULT_BINARY_CACHE = Join-Path $base 'vcpkg-cache'
    $env:VCPKG_DOWNLOADS = Join-Path $base 'vcpkg-downloads'
    New-Item -ItemType Directory -Force $env:VCPKG_DEFAULT_BINARY_CACHE | Out-Null
    New-Item -ItemType Directory -Force $env:VCPKG_DOWNLOADS | Out-Null
    # The NextClient dependencies nest deeply enough to pass Windows' 260-character
    # path limit, so their folders get the shortest names below the work folder.
    $official = if ($Folder) { @{ WorkDirectory = Join-Path $base 'a' } } else { @{} }
    $fork = if ($Folder) { @{ WorkDirectory = Join-Path $base 'b' } } else { @{} }
    & .\scripts\build-nextclient-client-mini.ps1 -OutputDirectory $dist @official
    & .\scripts\build-nextclient-client-mini.ps1 -Variant fork -OutputDirectory $dist @fork
    pwsh.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File .\xash-mac\build-windows.ps1 -OutputDirectory $dist; CheckExit
    Copy-Item target\x86_64-pc-windows-msvc\release\game-inspector.exe (Join-Path $dist 'game-inspector-win-x64.exe')
    Copy-Item target\i686-pc-windows-msvc\release\papamo_cosmetic_module.dll (Join-Path $dist 'papamo-cosmetic-module-win-x86.dll')
} else {
    $env:LOCAL_HELPER_ASSET_DIR = Join-Path $root 'approved-helper'
    npm.cmd ci; CheckExit
    # The desktop package always carries the standalone session supervisor.
    node --experimental-strip-types scripts/prepare-game-inspector.mjs win x64; CheckExit
    node scripts/build-native-sticker-baker.mjs --check; CheckExit
    cargo test --manifest-path web-helper/Cargo.toml --locked; CheckExit
    cargo build --manifest-path web-helper/Cargo.toml --release --locked; CheckExit
    Copy-Item web-helper/target/release/competitive16-web-helper.exe (Join-Path $dist 'competitive16-web-helper.exe')
    $settings = Get-Content (Join-Path $root 'build-environment.json') -Raw | ConvertFrom-Json
    foreach ($name in @('API_BASE_URL','MATCHMAKING_WS_URL','DISCORD_CLIENT_ID','DISCORD_LARGE_IMAGE_KEY')) {
        $property = $settings.PSObject.Properties[$name]
        if ($null -ne $property) { [Environment]::SetEnvironmentVariable($name, [string]$property.Value, 'Process') }
    }
    $env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
    npm.cmd run verify; CheckExit
    npm.cmd run test:helper; CheckExit
    node --experimental-strip-types --experimental-vm-modules --test scripts/renderer-update.test.mjs scripts/renderer-update-package.test.mjs scripts/updater-tolerance.test.mjs scripts/update-banner.test.mjs scripts/cs13-bootstrap.test.mjs scripts/cs13-controls.test.mjs scripts/game-display.test.mjs scripts/custom-room-settings.test.mjs scripts/goldsrc-client-capabilities.test.mjs scripts/shared-model-directory.test.mjs scripts/windows-cosmetic-compatibility.test.mjs scripts/windows-cosmetic-recovery.test.mjs; CheckExit
    npm.cmd run build:win; CheckExit
    node scripts/package-helper-runtime.mjs dist/win-unpacked dist win; CheckExit
    node --experimental-strip-types scripts/check-release-backend.mjs; CheckExit
    Get-ChildItem dist -File | Where-Object { $_.Name -match '\.(exe|blockmap|asar)$|^latest.*\.yml$|^renderer-update-.*\.unsigned\.json$' } | Copy-Item -Destination $dist
    Get-ChildItem dist -File | Where-Object { $_.Name -match '^helper-runtime-win-x64\.tar\.gz(\.unsigned\.json)?$' } | Copy-Item -Destination $dist
}
Write-Output "Local Windows $Kind build completed for $Commit"

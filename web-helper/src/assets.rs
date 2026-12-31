//! Verified assets only, confined to managed game namespaces and a local cache.
use super::*;
use regex::Regex;
use std::{
    collections::HashSet,
    io::Read,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        LazyLock,
    },
};
static BUSY: AtomicBool = AtomicBool::new(false);
// A catalog download holds the asset lock for its whole run. A match that
// needs its own files must not wait behind it, so the catalog stops between
// files while a match is being prepared and is started again later.
static MATCH_PENDING: AtomicUsize = AtomicUsize::new(0);
const CATALOG_PAUSED: &str = "ASSET_SYNC_PAUSED";
struct MatchPending;
impl MatchPending {
    fn begin() -> Self {
        MATCH_PENDING.fetch_add(1, Ordering::SeqCst);
        Self
    }
}
impl Drop for MatchPending {
    fn drop(&mut self) {
        MATCH_PENDING.fetch_sub(1, Ordering::SeqCst);
    }
}
fn catalog_must_yield(match_id: Option<&str>) -> bool {
    match_id.is_none() && MATCH_PENDING.load(Ordering::SeqCst) > 0
}
fn paused_progress(old: Progress) -> Progress {
    Progress { status: "idle".into(), current_file: None, error_code: None, ..old }
}
pub fn busy() -> bool {
    BUSY.load(Ordering::Relaxed)
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Progress {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub match_id: Option<String>,
    // Preserve transfers that finish between browser polls.
    #[serde(default)]
    pub downloaded: bool,
    pub status: String,
    pub completed_files: usize,
    pub total_files: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
}
#[derive(Deserialize)]
struct Asset {
    path: String,
    sha256: Option<String>,
    #[serde(default, rename = "mapResource")]
    map_resource: bool,
}
#[derive(Deserialize)]
struct Manifest {
    assets: Vec<Asset>,
}
static MODEL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^models/16competitive/[a-z0-9_]+/([a-f0-9]{16,64})/(?:view|player|world|v|p|w)\.mdl$",
    )
    .unwrap()
});
static AUDIO: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^sound/16competitive/[a-z0-9_]+/([a-f0-9]{16,64})/action\.wav$").unwrap()
});
static SPRITE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^sprites/16competitive/[a-z0-9_]+/([a-f0-9]{16,64})/(?:explosion|e|gas)\.spr$")
        .unwrap()
});
static CATALOG: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:models|sound|sprites)/16competitive/[a-zA-Z0-9_/-]+\.(?:mdl|wav|spr)$")
        .unwrap()
});
static MAP_RESOURCE: LazyLock<Regex> = LazyLock::new(|| Regex::new(
    r"^(?:maps/[a-zA-Z0-9_./-]+\.(?:txt|res)|models/[a-zA-Z0-9_./-]+\.mdl|sound/[a-zA-Z0-9_./-]+\.(?:wav|mp3)|sprites/[a-zA-Z0-9_./-]+\.(?:spr|txt)|gfx/[a-zA-Z0-9_./-]+\.(?:tga|bmp)|overviews/[a-zA-Z0-9_./-]+\.(?:txt|bmp|tga)|resource/[a-zA-Z0-9_./-]+\.(?:txt|res|bmp|tga)|events/[a-zA-Z0-9_./-]+\.sc|media/[a-zA-Z0-9_./-]+\.(?:wav|mp3|png|jpg|webp|gif|mp4|webm)|[a-zA-Z0-9_.-]+\.wad)$"
).unwrap());
static RESERVED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)").unwrap());
static MAP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^maps/[a-z0-9_]{1,64}\.bsp$").unwrap());
const PING: &[&str] = &[
    "models/16competitive/ping/v2/ef_gundrop.mdl",
    "models/16competitive/ping/v2/ef_gundrop_red.mdl",
    "sound/16competitive/ping/v1/ping.wav",
    "sound/16competitive/ping/v1/item.wav",
    "sound/16competitive/ping/v1/enemy.wav",
];
fn hash_for(asset: &Asset, catalog: bool) -> Result<String, String> {
    if asset.path.len() > 256
        || asset
            .path
            .split('/')
            .any(|p| p.is_empty() || p == "." || p == "..")
    {
        return Err("Invalid managed asset path".into());
    }
    let path_hash = [&*MODEL, &*AUDIO, &*SPRITE]
        .into_iter()
        .find_map(|r| r.captures(&asset.path).map(|v| v[1].to_owned()));
    if asset.map_resource {
        if catalog || asset.sha256.is_none() || asset.path.contains("..") || asset.path.contains("/16competitive/")
            || !MAP_RESOURCE.is_match(&asset.path) || asset.path.split('/').any(|p| p.ends_with('.') || RESERVED.is_match(p)) {
            return Err("Invalid map resource path".into());
        }
    } else if !(if catalog {
        CATALOG.is_match(&asset.path)
    } else {
        CATALOG.is_match(&asset.path) || PING.contains(&asset.path.as_str()) || MAP.is_match(&asset.path)
    }) {
        return Err("Unsupported managed asset path".into());
    }
    if let Some(hash) = &asset.sha256 {
        if hash.len() != 64
            || !hash
                .bytes()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
            || path_hash.as_ref().is_some_and(|h| !hash.starts_with(h))
        {
            return Err("Invalid managed asset hash".into());
        }
        return Ok(hash.clone());
    }
    if !catalog {
        if let Some(hash) = path_hash {
            return Ok(hash);
        }
    }
    Err("Managed asset is missing its hash".into())
}
fn limit(path: &str) -> u64 {
    if MAP.is_match(path) {
        128 * 1024 * 1024
    } else {
        20 * 1024 * 1024
    }
}
fn valid_header(path: &str, head: &[u8]) -> bool {
    if MAP_RESOURCE.is_match(path) && !path.contains("/16competitive/") {
        if path.ends_with(".wad") { return head.starts_with(b"WAD2") || head.starts_with(b"WAD3"); }
        if path.ends_with(".bmp") { return head.starts_with(b"BM"); }
        if !path.ends_with(".mdl") && !path.ends_with(".wav") && !path.ends_with(".spr") { return !head.is_empty(); }
    }
    if head.len() < 16 {
        return false;
    }
    if path.ends_with(".mdl") {
        head.starts_with(b"IDST") && head[4..8] == 10i32.to_le_bytes()
    } else if path.ends_with(".wav") {
        head.starts_with(b"RIFF") && &head[8..12] == b"WAVE"
    } else if path.ends_with(".spr") {
        head.starts_with(b"IDSP")
    } else {
        head[..4] == 30i32.to_le_bytes()
    }
}
fn checked_file(path: &Path) -> Result<fs::File, String> {
    if !fs::symlink_metadata(path)
        .map_err(|e| e.to_string())?
        .is_file()
    {
        return Err("Asset is not a regular file".into());
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW);
    }
    options.open(path).map_err(|e| e.to_string())
}
fn matches(path: &Path, asset: &Asset, expected: &str) -> bool {
    let Ok(mut file) = checked_file(path) else {
        return false;
    };
    let Ok(metadata) = file.metadata() else {
        return false;
    };
    if metadata.len() == 0 || metadata.len() > limit(&asset.path) {
        return false;
    }
    let mut header = [0; 16];
    let header = &mut header[..metadata.len().min(16) as usize];
    if file.read_exact(header).is_err() || !valid_header(&asset.path, header) {
        return false;
    }
    let mut hash = Sha256::new();
    hash.update(&*header);
    let mut buffer = [0; 65536];
    let mut size = header.len() as u64;
    loop {
        match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                size += n as u64;
                if size > limit(&asset.path) {
                    return false;
                }
                hash.update(&buffer[..n]);
            }
            Err(_) => return false,
        }
    }
    format!("{:x}", hash.finalize()).starts_with(expected)
}
fn destination(root: &Path, path: &str) -> Result<PathBuf, String> {
    let canonical = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut current = canonical.clone();
    let parts: Vec<_> = path.split('/').collect();
    for (index, part) in parts.iter().enumerate() {
        if part.is_empty() || *part == "." || *part == ".." || part.contains(['\\', ':', '\0']) {
            return Err("Unsafe managed asset path".into());
        }
        current.push(part);
        match fs::symlink_metadata(&current) {
            Ok(meta) if linked(&meta) => {
                return Err("Managed asset directory contains a symbolic link".into())
            }
            Ok(meta) if index + 1 < parts.len() && !meta.is_dir() => {
                return Err("Managed asset parent is not a directory".into())
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && index + 1 < parts.len() => {
                fs::create_dir(&current).map_err(|e| e.to_string())?;
            }
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
        if current.parent().is_none_or(|p| !p.starts_with(&canonical)) {
            return Err("Managed asset escaped its root".into());
        }
    }
    Ok(current)
}

fn linked(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        return metadata.file_attributes() & 0x400 != 0; // FILE_ATTRIBUTE_REPARSE_POINT
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Electron's default userData location, shared by the desktop and companion
/// runtime. Never derive an approved storage root from the game link itself.
static COMPATIBILITY_CONFIG_HOME: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
static DESKTOP_USER_DATA: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

// This root comes from Electron over its private inherited pipe, never from
// the game junction or a server manifest. Reject reparse points in its ancestry.
pub(crate) fn set_desktop_user_data(path: PathBuf) -> Result<(), String> {
    validate_desktop_user_data(&path)?;
    DESKTOP_USER_DATA.set(path).map_err(|_| "Desktop asset storage already set".into())
}

fn validate_desktop_user_data(path: &Path) -> Result<(), String> {
    if !path.is_absolute() || path.components().any(|part| matches!(part, std::path::Component::ParentDir)) {
        return Err("Invalid desktop asset storage".into());
    }
    for parent in path.ancestors() {
        let metadata = fs::symlink_metadata(parent).map_err(|_| "Invalid desktop asset storage")?;
        if linked(&metadata) || !metadata.is_dir() { return Err("Invalid desktop asset storage".into()); }
    }
    Ok(())
}

// Supplied only through the private compatibility handoff, independently of
// the game symlink. Keep the same ancestor and destination validation below.
pub(crate) fn set_compatibility_config_home(path: PathBuf) -> Result<(), String> {
    if !path.is_absolute() { return Err("Invalid compatibility cache root".into()); }
    let path = fs::canonicalize(path).map_err(|_| "Invalid compatibility cache root")?;
    if !path.is_dir() { return Err("Invalid compatibility cache root".into()); }
    COMPATIBILITY_CONFIG_HOME.set(path).map_err(|_| "Compatibility cache root already set".into())
}

pub(crate) fn desktop_config_home() -> Result<PathBuf, String> {
    if let Some(path) = COMPATIBILITY_CONFIG_HOME.get() { return Ok(path.clone()); }
    #[cfg(windows)]
    let home = env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(windows))]
    let home = env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|home| home.is_absolute())
        .or_else(|| env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")));
    home.filter(|home| home.is_absolute())
        .ok_or_else(|| "Managed asset directory contains a symbolic link".into())
}

/// Accept only the launcher's existing models/16competitive link. Resolve all
/// writes against the independently approved physical cache, never through the
/// game link. Ordinary installations continue to use their existing directory.
pub(crate) fn game_destination(root: &Path, path: &str) -> Result<PathBuf, String> {
    game_destination_in_profile(root, path, &desktop_config_home, DESKTOP_USER_DATA.get().map(PathBuf::as_path))
}

#[cfg(test)]
fn game_destination_under(
    root: &Path,
    path: &str,
    config_home: &impl Fn() -> Result<PathBuf, String>,
) -> Result<PathBuf, String> {
    game_destination_in_profile(root, path, config_home, None)
}

fn game_destination_in_profile(
    root: &Path,
    path: &str,
    config_home: &impl Fn() -> Result<PathBuf, String>,
    profile: Option<&Path>,
) -> Result<PathBuf, String> {
    let Some(suffix) = path.strip_prefix("models/16competitive/") else {
        return destination(root, path);
    };
    let game = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let models = game.join("models");
    // Do not inspect or follow a namespace underneath an unapproved parent link.
    match fs::symlink_metadata(&models) {
        Ok(meta) if linked(&meta) => {
            return Err("Managed asset directory contains a symbolic link".into());
        }
        Ok(meta) if !meta.is_dir() => {
            return Err("Managed asset parent is not a directory".into());
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return destination(root, path);
        }
        Err(error) => return Err(error.to_string()),
        _ => {}
    }
    let namespace = models.join("16competitive");
    match fs::symlink_metadata(&namespace) {
        Ok(meta) if linked(&meta) => {}
        Ok(_) => return destination(root, path),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return destination(root, path);
        }
        Err(error) => return Err(error.to_string()),
    }
    let mut approved = if let Some(profile) = profile {
        validate_desktop_user_data(profile)?;
        fs::canonicalize(profile).map_err(|e| e.to_string())?
    } else {
        let home = fs::canonicalize(config_home()?).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    relink_stale_launcher_namespace(&namespace, &home)?;
        let profile = home.join("16competitive-client");
        validate_desktop_user_data(&profile)?;
        profile
    };
    for part in ["game-assets", "models", "16competitive"] {
        approved.push(part);
        let metadata = fs::symlink_metadata(&approved).map_err(|e| e.to_string())?;
        if linked(&metadata) {
            return Err("Managed asset directory contains a symbolic link".into());
        }
        if !metadata.is_dir() {
            return Err("Managed asset parent is not a directory".into());
        }
    }
    let approved = fs::canonicalize(approved).map_err(|e| e.to_string())?;
    if fs::canonicalize(namespace).map_err(|e| e.to_string())? != approved {
        return Err("Managed asset directory contains a symbolic link".into());
    }
    destination(&approved, suffix)
}
/// A game library can outlive the account that linked it: after a reinstall or
/// a renamed home directory, the launcher's link still names the previous
/// user's storage and resolves to nothing. Only that exact case is repaired: a
/// dangling link whose literal target has the launcher's own layout is pointed
/// at the current user's approved storage. A dangling link owns no player
/// bytes, so nothing is merged or overwritten. Links that resolve anywhere, and
/// dangling links of any other shape, are left for the checks in the caller.
#[cfg(unix)]
fn relink_stale_launcher_namespace(namespace: &Path, home: &Path) -> Result<(), String> {
    const LAYOUT: [&str; 4] = ["16competitive-client", "game-assets", "models", "16competitive"];
    match fs::metadata(namespace) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        _ => return Ok(()),
    }
    let Ok(stale) = fs::read_link(namespace) else { return Ok(()) };
    if !stale.is_absolute()
        || !stale.ends_with(LAYOUT.iter().collect::<PathBuf>())
        || stale.components().any(|part| !matches!(part, std::path::Component::RootDir | std::path::Component::Normal(_)))
    {
        return Ok(());
    }
    let mut approved = home.to_path_buf();
    for part in LAYOUT {
        approved.push(part);
        match fs::symlink_metadata(&approved) {
            Ok(meta) if linked(&meta) => {
                return Err("Managed asset directory contains a symbolic link".into())
            }
            Ok(meta) if !meta.is_dir() => {
                return Err("Managed asset parent is not a directory".into())
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                fs::create_dir(&approved).map_err(|e| e.to_string())?;
            }
            Err(error) => return Err(error.to_string()),
        }
    }
    if stale == approved {
        return Ok(());
    }
    // Rename a fresh link over the stale one, so the path is never absent.
    let fresh = namespace.with_file_name(format!("16competitive.relink-{}", uuid::Uuid::new_v4()));
    std::os::unix::fs::symlink(&approved, &fresh).map_err(|e| e.to_string())?;
    fs::rename(&fresh, namespace).map_err(|e| {
        let _ = fs::remove_file(&fresh);
        e.to_string()
    })
}
fn write_progress(value: &Progress) {
    if let Ok(dir) = user_config_dir() {
        let temp = dir.join(format!("asset-progress.{}.tmp", uuid::Uuid::new_v4()));
        let target = dir.join("asset-progress.json");
        if fs::write(&temp, serde_json::to_vec(value).unwrap_or_default()).is_ok() {
            let _ = fs::rename(temp, target);
        }
    }
}
pub fn status() -> Progress {
    let read = || -> Option<Progress> {
        let path = user_config_dir().ok()?.join("asset-progress.json");
        let meta = fs::metadata(&path).ok()?;
        if meta.len() > 1024 || meta.modified().ok()?.elapsed().ok()?.as_secs() > 180 {
            return None;
        }
        serde_json::from_slice(&fs::read(path).ok()?).ok()
    };
    read().unwrap_or(Progress {
        match_id: None, downloaded: false,
        status: "idle".into(),
        completed_files: 0,
        total_files: 0,
        current_file: None,
        error_code: None,
    })
}
pub(crate) fn api(origin: &str, token: &str) -> Result<ureq::Agent, String> {
    api_with_timeout(origin, token, Duration::from_secs(90))
}
pub(crate) fn api_with_timeout(origin: &str, token: &str, timeout: Duration) -> Result<ureq::Agent, String> {
    Ok(asset_agent(origin, token)?.timeout(timeout).build())
}
fn asset_agent(origin: &str, token: &str) -> Result<ureq::AgentBuilder, String> {
    if competitive16_web_helper::allowed_api_origin(origin, cfg!(debug_assertions)).as_deref()
        != Some(origin)
        || token.len() > 8192
        || token.is_empty()
        || !token.bytes().all(|c| c > 32 && c < 127)
    {
        return Err("Invalid asset session".into());
    }
    Ok(crate::tls::agent_builder().redirects(0))
}
pub(crate) fn request(agent: &ureq::Agent, url: &str, token: &str, max: u64) -> Result<Vec<u8>, String> {
    let reply = agent
        .get(url)
        .set("Authorization", &format!("Bearer {token}"))
        .set("X-16C-Finish-Assets", "v1")
        .set("X-16C-Map-Resources", "v1")
        .set("X-16C-Ping-Sprites", "v3")
        .call()
        .map_err(|error| match error {
            ureq::Error::Status(401 | 403, _) => "ASSET_AUTH_FAILED",
            ureq::Error::Status(404, _) => "ASSET_NOT_FOUND",
            ureq::Error::Status(_, _) => "ASSET_SERVICE_UNAVAILABLE",
            ureq::Error::Transport(_) => "ASSET_NETWORK_FAILED",
        })?;
    let mut bytes = Vec::new();
    let mut input = reply.into_reader().take(max + 1);
    let started = std::time::Instant::now();
    let mut chunk = [0u8; 32 * 1024];
    loop {
        let n = input.read(&mut chunk).map_err(|_| "ASSET_NETWORK_FAILED")?;
        if n == 0 { break; }
        if started.elapsed() > Duration::from_secs(90) {
            return Err("ASSET_NETWORK_FAILED".into());
        }
        bytes.extend_from_slice(&chunk[..n]);
    }
    if bytes.len() as u64 > max {
        return Err("Managed asset exceeds its size limit".into());
    }
    Ok(bytes)
}
fn request_manifest(agent: &ureq::Agent, url: &str, token: &str) -> Result<Vec<u8>, String> {
    for attempt in 0..3 {
        match request(agent, url, token, 4 * 1024 * 1024) {
            Err(error) if matches!(error.as_str(), "ASSET_NETWORK_FAILED" | "ASSET_SERVICE_UNAVAILABLE") && attempt < 2 => {
                std::thread::sleep(Duration::from_millis(500 * (attempt + 1)));
            }
            result => return result,
        }
    }
    unreachable!()
}

// Return only bounded, credential-free codes over the browser bridge.
fn failed_progress(old: Progress, error: &str) -> Progress {
    let code = if matches!(error, "ASSET_AUTH_FAILED" | "ASSET_NOT_FOUND" | "ASSET_SERVICE_UNAVAILABLE" | "ASSET_NETWORK_FAILED" | "ASSET_VERIFICATION_FAILED") {
        error
    } else if matches!(error, "Managed asset exceeds its size limit" | "Asset changed during installation") {
        "ASSET_VERIFICATION_FAILED"
    } else if error.contains("manifest") || error.contains("hash") || error.contains("asset path") || error.contains("asset destination") {
        "ASSET_MANIFEST_INVALID"
    } else {
        "ASSET_STORAGE_FAILED"
    };
    Progress { status: "error".into(), error_code: Some(code.into()), ..old }
}

/// A file from a mirror, when it is exactly the one the API listed.
fn from_mirror(mirror: &mut crate::asset_mirror::Mirror, asset: &Asset, expected: &str) -> Option<Vec<u8>> {
    let bytes = mirror.get(&asset.path, limit(&asset.path))?;
    if valid_header(&asset.path, &bytes) && format!("{:x}", Sha256::digest(&bytes)).starts_with(expected) {
        return Some(bytes);
    }
    mirror.wrong_file();
    None
}
fn download_verified(agent: &ureq::Agent, url: &str, token: &str, asset: &Asset, expected: &str) -> Result<Vec<u8>, String> {
    let mut last_error = "ASSET_VERIFICATION_FAILED".to_string();
    for attempt in 0..3 {
        match request(agent, url, token, limit(&asset.path)) {
            Ok(bytes) if valid_header(&asset.path, &bytes)
                && format!("{:x}", Sha256::digest(&bytes)).starts_with(expected) => return Ok(bytes),
            Ok(_) => last_error = "ASSET_VERIFICATION_FAILED".into(),
            Err(error) => last_error = error,
        }
        if matches!(last_error.as_str(), "ASSET_AUTH_FAILED" | "ASSET_NOT_FOUND") { break; }
        if attempt < 2 { std::thread::sleep(Duration::from_millis(500 * (attempt + 1))); }
    }
    Err(last_error)
}

fn sync(root: &Path, origin: &str, token: &str, match_id: Option<&str>, final_destination: bool) -> Result<(), String> {
    // A total ureq timeout overrides the socket idle timeout. Give slow, active
    // transfers their full budget, but retry a silent connection much sooner.
    let agent = asset_agent(origin, token)?
        .timeout_connect(Duration::from_secs(8))
        .timeout_read(Duration::from_secs(12))
        .timeout_write(Duration::from_secs(12))
        .build();
    let config = user_config_dir()?;
    fs::create_dir_all(&config).map_err(|e| e.to_string())?;
    let lock = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(config.join("asset-sync.lock"))
        .map_err(|e| e.to_string())?;
    let mut downloaded = false;
    fs2::FileExt::lock_exclusive(&lock).map_err(|e| e.to_string())?;
    write_progress(&Progress {
        match_id: match_id.map(str::to_owned), downloaded,
        status: "syncing".into(),
        completed_files: 0,
        total_files: 0,
        current_file: None,
        error_code: None,
    });
    let result: Result<(), String> = (|| {
        let manifest_url = if let Some(id) = match_id {
            format!("{origin}/matches/{id}/assets")
        } else {
            format!("{origin}/skins/assets/manifest")
        };
        let mut manifest: Manifest =
            serde_json::from_slice(&request_manifest(&agent, &manifest_url, token)?)
                .map_err(|_| "Invalid asset manifest")?;
        if manifest.assets.len() > 20000 {
            return Err("Asset manifest is too large".into());
        }
        let mut seen = HashSet::new();
        // Validate the complete manifest before creating any game destinations.
        for asset in &manifest.assets {
            if asset.map_resource && match_id.is_none() { return Err("Invalid catalog map resource".into()); }
            hash_for(asset, match_id.is_none())?;
            if !seen.insert(asset.path.clone()) {
                return Err("Duplicate managed asset destination".into());
            }
        }
        // Keep full-catalog audio out even when talking to an older regional API.
        if match_id.is_none() {
            manifest
                .assets
                .retain(|asset| !asset.path.starts_with("sound/16competitive/music/"));
        }
        let cache = config.join("game-assets/cache");
        fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
        let total = manifest.assets.len();
        // Looked for when the first file has to be downloaded.
        let mut mirror: Option<Option<crate::asset_mirror::Mirror>> = None;
        for (index, asset) in manifest.assets.iter().enumerate() {
            if catalog_must_yield(match_id) { return Err(CATALOG_PAUSED.into()); }
            if match_id.is_some() { crate::desktop_session::report_progress("assets", index, total); }
            let expected = hash_for(asset, match_id.is_none())?;
            let target = game_destination(root, &asset.path)?;
            if !matches(&target, asset, &expected) {
                let cached = destination(
                    &cache,
                    &format!(
                        "{expected}.{}",
                        Path::new(&asset.path)
                            .extension()
                            .and_then(|v| v.to_str())
                            .ok_or("Invalid asset extension")?
                    ),
                )?;
                if !matches(&cached, asset, &expected) {
                    let mut url = url::Url::parse(origin).map_err(|_| "Invalid asset API")?;
                    url.set_path(&if let Some(id) = match_id {
                        format!("/matches/{id}/assets/file")
                    } else {
                        "/skins/assets/file".into()
                    });
                    url.query_pairs_mut().append_pair("path", &asset.path);
                    if match_id.is_some() { crate::desktop_session::report_progress("downloading", index, total); }
                    downloaded = true;
                    // A filename signals a real transfer, not a cached hash check.
                    write_progress(&Progress {
                        match_id: match_id.map(str::to_owned), downloaded,
                        status: "syncing".into(), completed_files: index, total_files: total,
                        current_file: Some(asset.path.clone()), error_code: None,
                    });
                    let mirror = mirror.get_or_insert_with(|| crate::asset_mirror::choose(origin));
                    let bytes = match mirror.as_mut().and_then(|mirror| from_mirror(mirror, asset, &expected)) {
                        Some(bytes) => bytes,
                        None => download_verified(&agent, url.as_str(), token, asset, &expected)?,
                    };
                    let temp = cached.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
                    let mut options = OpenOptions::new();
                    options.create_new(true).write(true);
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::OpenOptionsExt;
                        options.mode(0o600);
                    }
                    let mut file = options.open(&temp).map_err(|e| e.to_string())?;
                    file.write_all(&bytes).map_err(|e| e.to_string())?;
                    file.sync_all().map_err(|e| e.to_string())?;
                    drop(file);
                    fs::rename(temp, &cached).map_err(|e| e.to_string())?;
                }
                let temp = target.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
                fs::copy(&cached, &temp).map_err(|e| e.to_string())?;
                if !matches(&temp, asset, &expected) {
                    let _ = fs::remove_file(temp);
                    return Err("Asset changed during installation".into());
                }
                if asset.map_resource {
                    let result = fs::hard_link(&temp, &target);
                    fs::remove_file(&temp).map_err(|e| e.to_string())?;
                    if let Err(e) = result {
                        if e.kind() != std::io::ErrorKind::AlreadyExists || !matches(&target, asset, &expected) {
                            return Err("Conflicting local map resource".into());
                        }
                    }
                } else {
                    fs::rename(temp, target).map_err(|e| e.to_string())?;
                }
            }
            write_progress(&Progress {
                match_id: match_id.map(str::to_owned), downloaded,
                status: "syncing".into(),
                completed_files: index + 1,
                total_files: total,
                current_file: None,
                error_code: None,
            });
        }
        write_progress(&Progress {
            match_id: match_id.map(str::to_owned), downloaded,
            status: if final_destination { "ready" } else { "syncing" }.into(),
            completed_files: total,
            total_files: total,
            current_file: None,
            error_code: None,
        });
        Ok(())
    })();
    if let Err(error) = &result {
        write_progress(&if error == CATALOG_PAUSED { paused_progress(status()) } else { failed_progress(status(), error) });
    }
    result
}
pub fn prepare_match(
    root: &Path,
    connection: &Connection,
    origin: &str,
    token: &str,
) -> Result<(), String> {
    let _pending = MatchPending::begin();
    sync(root, origin, token, Some(&connection.match_id), true)
}
fn catalog_destinations(prefs: &crate::Preferences, game: Option<&str>, policy: Option<&crate::managed_installations::Policy>) -> Result<Vec<PathBuf>, String> {
    if game.is_some_and(|game| !matches!(game, "cs13" | "cs16")) { return Err("Invalid game".into()); }
    let preferred_game = game;
    let mut destinations = Vec::new();
    for (game, folder) in [("cs13", prefs.cs13.as_ref()), ("cs16", prefs.cs16.as_ref())] {
        if preferred_game.is_some_and(|preferred| preferred != game) { continue; }
        if let Some((root, _, mod_dir)) = crate::managed_installations::selected(policy, folder, game) {
            let destination = root.join(mod_dir);
            if !destinations.contains(&destination) { destinations.push(destination); }
        }
    }
    if destinations.is_empty() { return Err("No configured Counter-Strike installation was found".into()); }
    Ok(destinations)
}
pub fn start_catalog(origin: String, token: String, _repair: bool, game: Option<&str>) -> Result<Progress, String> {
    api(&origin, &token)?;
    let prefs = settings_bridge::load()?;
    let policy = crate::managed_installations::fetch(&origin, &token)?;
    let destinations = catalog_destinations(&prefs, game, policy.as_ref())?;
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("An asset download is already running. Wait for it to finish, then retry.".into());
    }
    write_progress(&Progress {
        match_id: None, downloaded: false,
        status: "syncing".into(),
        completed_files: 0,
        total_files: 0,
        current_file: None,
        error_code: None,
    });
    std::thread::spawn(move || {
        // Reuse verified cache content, but install it into every configured adapter.
        for (index, root) in destinations.iter().enumerate() {
            if let Err(error) = sync(root, &origin, &token, None, index + 1 == destinations.len()) {
                if error != CATALOG_PAUSED { write_progress(&failed_progress(status(), &error)); }
                break;
            }
        }
        BUSY.store(false, Ordering::SeqCst);
    });
    Ok(status())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_yields_only_while_a_match_is_being_prepared() {
        assert!(!catalog_must_yield(None));
        {
            let _pending = MatchPending::begin();
            assert!(catalog_must_yield(None));
            assert!(!catalog_must_yield(Some("match")));
            let paused = paused_progress(Progress { match_id: None, downloaded: false, status: "syncing".into(), completed_files: 80, total_files: 100, current_file: Some("a.mdl".into()), error_code: None });
            assert_eq!((paused.status.as_str(), paused.completed_files, paused.total_files), ("idle", 80, 100));
            assert!(paused.current_file.is_none() && paused.error_code.is_none());
        }
        assert!(!catalog_must_yield(None));
    }

    #[test]
    fn failed_download_keeps_filename_counts_and_only_a_safe_error_code() {
        let progress = Progress { match_id: None, downloaded: false, status: "syncing".into(), completed_files: 7, total_files: 223,
            current_file: Some("models/16competitive/knife/aaaaaaaaaaaaaaaa/v.mdl".into()), error_code: None };
        let failed = failed_progress(progress.clone(), "Permission denied (os error 13)");
        assert_eq!(failed.status, "error");
        assert_eq!(failed.completed_files, 7);
        assert_eq!(failed.total_files, 223);
        assert_eq!(failed.current_file, progress.current_file);
        assert_eq!(failed.error_code.as_deref(), Some("ASSET_STORAGE_FAILED"));
        let failed = failed_progress(progress, "ASSET_AUTH_FAILED");
        assert_eq!(failed.error_code.as_deref(), Some("ASSET_AUTH_FAILED"));
        assert!(!serde_json::to_string(&failed).unwrap().contains("Permission denied"));
    }

    #[test]
    fn idle_body_is_retried_before_the_server_closes() {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/manifest", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let mut buffer = [0; 4096];
            let (mut stalled, _) = listener.accept().unwrap();
            let _ = stalled.read(&mut buffer).unwrap();
            stalled.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{").unwrap();
            // Keep the first connection open until the retry succeeds.
            listener.set_nonblocking(true).unwrap();
            let start = std::time::Instant::now();
            while start.elapsed() < Duration::from_secs(4) {
                if let Ok((mut retry, _)) = listener.accept() {
                    let _ = retry.read(&mut buffer).unwrap();
                    retry.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}").unwrap();
                    return;
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            panic!("no retry during stalled response");
        });
        let agent = crate::tls::agent_builder().timeout_read(Duration::from_millis(150)).build();
        assert_eq!(request_manifest(&agent, &url, "fixture").unwrap(), b"{}");
        server.join().unwrap();
    }

    #[test]
    fn manifest_retries_transient_server_failure_but_preserves_auth_failure() {
        use std::net::TcpListener;
        for (statuses, expected) in [(vec![503, 200], None), (vec![401], Some("ASSET_AUTH_FAILED"))] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let url = format!("http://{}/manifest", listener.local_addr().unwrap());
            let server = std::thread::spawn(move || {
                for status in statuses {
                    let (mut socket, _) = listener.accept().unwrap();
                    let mut buffer = [0; 4096];
                    let _ = socket.read(&mut buffer).unwrap();
                    write!(socket, "HTTP/1.1 {status} Test\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}").unwrap();
                }
            });
            let result = request_manifest(&crate::tls::agent_builder().build(), &url, "fixture");
            if let Some(error) = expected { assert_eq!(result.unwrap_err(), error); }
            else { assert_eq!(result.unwrap(), b"{}"); }
            server.join().unwrap();
        }
    }

    #[test]
    fn catalog_uses_both_versions_or_only_the_explicit_game_without_fallback() {
        let folder = test_root();
        let mut prefs = crate::Preferences::default();
        for (game, version) in [("cs13", "1.3"), ("cs16", "1.6")] {
            let root = folder.join(game);
            fs::create_dir_all(root.join("cstrike/cl_dlls")).unwrap();
            fs::write(root.join("hl.exe"), b"fixture").unwrap();
            fs::write(root.join("cstrike/cl_dlls/client.dll"), b"fixture").unwrap();
            fs::write(root.join("cstrike/liblist.gam"), format!("version \"{version}\"" )).unwrap();
            if game == "cs13" { prefs.cs13 = Some(root); } else { prefs.cs16 = Some(root); }
        }
        assert_eq!(catalog_destinations(&prefs, None, None).unwrap().len(), 2);
        let legacy = catalog_destinations(&prefs, Some("cs13"), None).unwrap();
        assert_eq!(legacy, vec![fs::canonicalize(folder.join("cs13/cstrike")).unwrap()]);
        prefs.cs13 = None;
        assert!(catalog_destinations(&prefs, Some("cs13"), None).is_err());
        assert_eq!(catalog_destinations(&prefs, None, None).unwrap().len(), 1);
        assert!(catalog_destinations(&prefs, Some("other"), None).is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn progress_keeps_old_helpers_compatible_and_reports_active_file() {
        let old: Progress = serde_json::from_str(
            r#"{"status":"syncing","completedFiles":0,"totalFiles":2}"#,
        ).unwrap();
        assert!(old.current_file.is_none());
        let current = Progress {
            current_file: Some("models/16competitive/knife/aaaaaaaaaaaaaaaa/v.mdl".into()),
            ..old
        };
        let json = serde_json::to_value(&current).unwrap();
        assert_eq!(
            json["currentFile"],
            "models/16competitive/knife/aaaaaaaaaaaaaaaa/v.mdl"
        );
        let ready = Progress { status: "ready".into(), current_file: None, ..current };
        assert!(serde_json::to_value(ready).unwrap().get("currentFile").is_none());
    }

    fn test_root() -> PathBuf {
        let root = env::temp_dir().join(format!("16c-shared-assets-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        root
    }

    fn shared_root(root: &Path) -> PathBuf {
        let shared = root.join("config/16competitive-client/game-assets/models/16competitive");
        fs::create_dir_all(&shared).unwrap();
        shared
    }

    #[cfg(unix)]
    fn link_directory(target: &Path, link: &Path) {
        std::os::unix::fs::symlink(target, link).unwrap();
    }

    #[cfg(windows)]
    fn link_directory(target: &Path, link: &Path) {
        // A junction exercises the actual Windows launcher layout without
        // requiring Developer Mode or the symbolic-link privilege. The script
        // is constant and paths are separate -File parameters, never code.
        let script = link.parent().unwrap().join(format!("junction-{}.ps1", uuid::Uuid::new_v4()));
        fs::write(&script, "param([string]$Link, [string]$Target)\n$ErrorActionPreference = 'Stop'\nNew-Item -ItemType Junction -Path $Link -Target $Target | Out-Null\n").unwrap();
        let result = hidden_command("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&script).arg("-Link").arg(link).arg("-Target").arg(target)
            .output().unwrap();
        fs::remove_file(script).unwrap();
        assert!(result.status.success(), "{}", String::from_utf8_lossy(&result.stderr));
    }

    #[test]
    fn ordinary_game_directories_do_not_require_desktop_storage() {
        let root = test_root();
        let path = game_destination_under(&root, "models/16competitive/knife/v.mdl", &|| {
            panic!("ordinary installation must not require desktop storage")
        }).unwrap();
        assert_eq!(path, root.canonicalize().unwrap().join("models/16competitive/knife/v.mdl"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn compatibility_cache_uses_host_root_not_prefix_storage() {
        let root = test_root();
        let shared = shared_root(&root);
        let game = root.join("cstrike");
        fs::create_dir_all(game.join("models")).unwrap();
        link_directory(&shared, &game.join("models/16competitive"));
        let prefix = root.join("windows-appdata");
        fs::create_dir_all(&prefix).unwrap();
        let path = "models/16competitive/knife/v.mdl";
        assert!(game_destination_under(&game, path, &|| Ok(prefix.clone())).is_err());
        let target = game_destination_under(&game, path, &|| Ok(root.join("config"))).unwrap();
        assert_eq!(target, shared.canonicalize().unwrap().join("knife/v.mdl"));
        // Reconnect must resolve the same physical cache without replacing the link.
        assert_eq!(game_destination_under(&game, path, &|| Ok(root.join("config"))).unwrap(), target);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn approved_model_links_use_physical_storage_for_both_game_versions() {
        let root = test_root();
        let shared = shared_root(&root);
        let path = "models/16competitive/knife/v.mdl";
        let mut bytes = vec![0; 16];
        bytes[..4].copy_from_slice(b"IDST");
        bytes[4..8].copy_from_slice(&10i32.to_le_bytes());
        let hash = format!("{:x}", Sha256::digest(&bytes));
        let asset = Asset { map_resource: false, path: path.into(), sha256: Some(hash.clone()) };
        for game in ["cstrike", "cstrk13"] {
            let game = root.join(game);
            fs::create_dir_all(game.join("models")).unwrap();
            link_directory(&shared, &game.join("models/16competitive"));
            let target = game_destination_under(&game, path, &|| Ok(root.join("config"))).unwrap();
            assert_eq!(target, shared.canonicalize().unwrap().join("knife/v.mdl"));
            fs::write(&target, &bytes).unwrap();
            assert!(matches(&target, &asset, &hash));
            assert!(!matches(&target, &asset, &"a".repeat(64)));
            assert!(linked(&fs::symlink_metadata(game.join("models/16competitive")).unwrap()));
            // Unlink only the test link before removing its fixture tree.
            #[cfg(windows)] fs::remove_dir(game.join("models/16competitive")).unwrap();
            #[cfg(unix)] fs::remove_file(game.join("models/16competitive")).unwrap();
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn desktop_handoff_uses_its_exact_profile_for_both_game_versions() {
        let root = test_root();
        let profile = root.join("isolated-profile");
        let shared = profile.join("game-assets/models/16competitive");
        fs::create_dir_all(&shared).unwrap();
        for version in ["cstrike", "cstrk13"] {
            let game = root.join(version);
            fs::create_dir_all(game.join("models")).unwrap();
            let link = game.join("models/16competitive");
            link_directory(&shared, &link);
            let path = "models/16competitive/ping/v2/ef_gundrop.mdl";
            assert!(game_destination_under(&game, path, &|| Ok(root.clone())).is_err());
            let target = game_destination_in_profile(&game, path, &|| panic!("must use the desktop profile"), Some(&profile)).unwrap();
            assert_eq!(target, shared.canonicalize().unwrap().join("ping/v2/ef_gundrop.mdl"));
            let other = root.join("other-profile");
            fs::create_dir_all(&other).unwrap();
            assert!(game_destination_in_profile(&game, path, &|| panic!(), Some(&other)).is_err());
            #[cfg(windows)] fs::remove_dir(&link).unwrap();
            #[cfg(unix)] fs::remove_file(&link).unwrap();
        }
        let alias = root.join("profile-alias");
        link_directory(&profile, &alias);
        assert!(validate_desktop_user_data(&alias).is_err());
        assert!(validate_desktop_user_data(&alias.join("game-assets")).is_err());
        #[cfg(windows)] fs::remove_dir(&alias).unwrap();
        #[cfg(unix)] fs::remove_file(&alias).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unexpected_namespace_links_are_not_redirected_or_replaced() {
        let root = test_root();
        let shared = shared_root(&root);
        let game = root.join("game");
        let outside = root.join("outside");
        fs::create_dir_all(game.join("models")).unwrap();
        fs::create_dir(&outside).unwrap();
        fs::write(outside.join("untouched.mdl"), b"player bytes").unwrap();
        link_directory(&outside, &game.join("models/16competitive"));
        assert!(game_destination_under(&game, "models/16competitive/knife/v.mdl", &|| Ok(root.join("config"))).is_err());
        assert_eq!(fs::read(outside.join("untouched.mdl")).unwrap(), b"player bytes");
        assert!(!shared.join("knife").exists());
        #[cfg(windows)] fs::remove_dir(game.join("models/16competitive")).unwrap();
        #[cfg(unix)] fs::remove_file(game.join("models/16competitive")).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn stale_launcher_links_from_a_previous_home_are_relinked_to_approved_storage() {
        let root = test_root();
        let game = root.join("game");
        fs::create_dir_all(game.join("models")).unwrap();
        let link = game.join("models/16competitive");
        let path = "models/16competitive/knife/v.mdl";
        fs::create_dir(root.join("config")).unwrap();
        let home = || Ok(root.join("config"));
        let approved = root.canonicalize().unwrap()
            .join("config/16competitive-client/game-assets/models/16competitive");
        // The reported layout: the library survived a reinstall under another user.
        link_directory(
            &root.join("previous-home/.config/16competitive-client/game-assets/models/16competitive"),
            &link,
        );
        let target = game_destination_under(&game, path, &home).unwrap();
        assert_eq!(target, approved.join("knife/v.mdl"));
        assert_eq!(fs::read_link(&link).unwrap(), approved);
        assert_eq!(fs::read_dir(game.join("models")).unwrap().count(), 1);
        // The repaired link is an ordinary approved link afterwards.
        assert_eq!(game_destination_under(&game, path, &home).unwrap(), target);
        // The current user's own link with deleted storage only regains its storage.
        fs::remove_dir_all(root.join("config/16competitive-client")).unwrap();
        assert_eq!(game_destination_under(&game, path, &home).unwrap(), target);
        assert_eq!(fs::read_link(&link).unwrap(), approved);
        // Dangling links of any other shape stay rejected and untouched.
        for other in [root.join("gone"), root.join("gone/game-assets/models/16competitive")] {
            fs::remove_file(&link).unwrap();
            link_directory(&other, &link);
            assert!(game_destination_under(&game, path, &home).is_err());
            assert_eq!(fs::read_link(&link).unwrap(), other);
        }
        // A redirected storage ancestor is never created through or replaced.
        fs::remove_file(&link).unwrap();
        fs::remove_dir_all(root.join("config/16competitive-client")).unwrap();
        fs::create_dir(root.join("outside")).unwrap();
        link_directory(&root.join("outside"), &root.join("config/16competitive-client"));
        let stale = root.join("previous-home/16competitive-client/game-assets/models/16competitive");
        link_directory(&stale, &link);
        assert!(game_destination_under(&game, path, &home).is_err());
        assert_eq!(fs::read_link(&link).unwrap(), stale);
        assert_eq!(fs::read_dir(root.join("outside")).unwrap().count(), 0);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn approved_namespace_does_not_approve_nested_or_parent_links() {
        let root = test_root();
        let shared = shared_root(&root);
        let game = root.join("game");
        let outside = root.join("outside");
        fs::create_dir_all(game.join("models")).unwrap();
        fs::create_dir(&outside).unwrap();
        link_directory(&shared, &game.join("models/16competitive"));
        link_directory(&outside, &shared.join("nested"));
        assert!(game_destination_under(&game, "models/16competitive/nested/v.mdl", &|| Ok(root.join("config"))).is_err());
        assert!(game_destination_under(&game, "models/16competitive/../escaped.mdl", &|| Ok(root.join("config"))).is_err());
        #[cfg(windows)] {
            fs::remove_dir(game.join("models/16competitive")).unwrap();
            fs::remove_dir(shared.join("nested")).unwrap();
        }
        #[cfg(unix)] {
            fs::remove_file(game.join("models/16competitive")).unwrap();
            fs::remove_file(shared.join("nested")).unwrap();
        }
        fs::remove_dir(game.join("models")).unwrap();
        link_directory(&outside, &game.join("models"));
        assert!(game_destination_under(&game, "models/16competitive/knife/v.mdl", &|| Ok(root.join("config"))).is_err());
        #[cfg(windows)] fs::remove_dir(game.join("models")).unwrap();
        #[cfg(unix)] fs::remove_file(game.join("models")).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_redirected_shared_storage_and_other_asset_namespaces() {
        let root = test_root();
        let shared = shared_root(&root);
        let game = root.join("game");
        fs::create_dir_all(game.join("models")).unwrap();
        fs::create_dir_all(game.join("sound")).unwrap();
        link_directory(&shared, &game.join("models/16competitive"));
        link_directory(&shared, &game.join("sound/16competitive"));
        assert!(game_destination_under(&game, "sound/16competitive/ping/ping.wav", &|| Ok(root.join("config"))).is_err());
        // Even if the game link ultimately resolves there, a redirected parent
        // inside the approved desktop cache must not authorize arbitrary storage.
        let user_data = root.join("config/16competitive-client");
        let renamed = root.join("config/redirected");
        fs::rename(&user_data, &renamed).unwrap();
        link_directory(&renamed, &user_data);
        assert!(game_destination_under(&game, "models/16competitive/knife/v.mdl", &|| Ok(root.join("config"))).is_err());
        #[cfg(windows)] {
            fs::remove_dir(game.join("models/16competitive")).unwrap();
            fs::remove_dir(game.join("sound/16competitive")).unwrap();
            fs::remove_dir(user_data).unwrap();
        }
        #[cfg(unix)] {
            fs::remove_file(game.join("models/16competitive")).unwrap();
            fs::remove_file(game.join("sound/16competitive")).unwrap();
            fs::remove_file(user_data).unwrap();
        }
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn rejects_unmanaged_paths_and_inconsistent_hashes() {
        for path in [
            "../config.cfg",
            "config.cfg",
            "models/v_ak47.mdl",
            "models/16competitive/a/../b.mdl",
            "models/16competitive/a//x.mdl",
        ] {
            assert!(hash_for(
                &Asset {
                    map_resource: false,
                    path: path.into(),
                    sha256: Some("a".repeat(64))
                },
                true
            )
            .is_err());
        }
        let valid = Asset {
            map_resource: false,
            path: format!("models/16competitive/knife/{}/v.mdl", "a".repeat(16)),
            sha256: Some("a".repeat(64)),
        };
        assert!(hash_for(&valid, false).is_ok());
        assert!(hash_for(
            &Asset {
                sha256: Some("b".repeat(64)),
                ..valid
            },
            false
        )
        .is_err());
    }
    #[cfg(unix)]
    #[test]
    fn never_follows_game_directory_symlinks() {
        let root = env::temp_dir().join(format!("16c-assets-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        std::os::unix::fs::symlink(env::temp_dir(), root.join("models")).unwrap();
        assert!(destination(&root, "models/16competitive/a.mdl").is_err());
        fs::remove_dir_all(root).unwrap();
    }
}

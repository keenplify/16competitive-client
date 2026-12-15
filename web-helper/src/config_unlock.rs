//! Owner decision, December 15, 2026: a community may ask that players'
//! `config.cfg` is writable when they play, because its installer ships the
//! file read-only and the game then cannot save settings.
//!
//! This is the only code allowed near `config.cfg`. It clears the read-only
//! attribute and nothing else: the file is never opened, read, written,
//! created, moved or deleted, and a link is left alone.

use std::path::Path;

/// Returns true when the attribute was cleared.
pub(crate) fn clear_read_only(file: &Path) -> bool {
    let Ok(metadata) = std::fs::symlink_metadata(file) else { return false };
    if !metadata.is_file() { return false; }
    let mut permissions = metadata.permissions();
    if !permissions.readonly() { return false; }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        permissions.set_mode(permissions.mode() | 0o200);
    }
    #[cfg(not(unix))]
    permissions.set_readonly(false);
    std::fs::set_permissions(file, permissions).is_ok()
}

fn requested(api: &str, token: &str) -> bool {
    crate::partner::request(api, token, "/partners/branding/me", false)
        .ok()
        .and_then(|value| value.get("branding")?.get("unlockGameConfig")?.as_bool())
        == Some(true)
}

/// Runs before every game start. A failure never blocks the launch: without
/// rights the attribute stays, and an elevated retry passes through here again.
pub(crate) fn apply(api: &str, token: &str, root: &Path, mod_dir: &str) {
    if !requested(api, token) { return; }
    for directory in [mod_dir, "cstrike"] {
        clear_read_only(&root.join(directory).join("config.cfg"));
        if mod_dir == "cstrike" { break; }
    }
}

#[cfg(test)]
mod tests {
    use super::clear_read_only;

    #[test]
    fn clears_only_the_attribute_of_an_existing_plain_file() {
        let directory = std::env::temp_dir().join(format!("config-unlock-{}", std::process::id()));
        std::fs::create_dir_all(&directory).unwrap();
        let file = directory.join("config.cfg");
        assert!(!clear_read_only(&file), "a missing file is not created");
        assert!(!file.exists());
        std::fs::write(&file, b"bind w +forward\n").unwrap();
        assert!(!clear_read_only(&file), "a writable file is left alone");
        let mut permissions = std::fs::metadata(&file).unwrap().permissions();
        permissions.set_readonly(true);
        std::fs::set_permissions(&file, permissions).unwrap();
        assert!(clear_read_only(&file));
        assert!(!std::fs::metadata(&file).unwrap().permissions().readonly());
        assert_eq!(std::fs::read(&file).unwrap(), b"bind w +forward\n");
        assert!(!clear_read_only(&directory), "a directory is ignored");
        std::fs::remove_dir_all(&directory).unwrap();
    }
}

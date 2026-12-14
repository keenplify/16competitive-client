//! Counter-Strike 1.3 menu fix for Windows 11, where the game shows a black screen when its menu
//! opens. A bundled helper program, pinned by SHA-256, runs beside the game and hooks it by its
//! executable path. The game is still started the usual way, so no launch argument, server
//! address, password or token ever reaches the profile. The fix is optional: every failure leaves
//! the game to start without it. The desktop launcher does the same in
//! src/main/game/cs13-display-fix.ts; keep the profile and the rules here equal to it.

use crate::windows_native::digest;
use std::{fs, path::{Path, PathBuf}, process::{Child, Command, Stdio}, time::{Duration, Instant}};

const FILES: [(&str, &[u8], &str); 2] = [
    ("dxwnd.exe", include_bytes!("../../resources/dxwnd/dxwnd.exe"),
        "d8d2f25be8ec746b6df31754a2e6c91b562b6c65ab1475d673fa95bf1b34cb82"),
    ("dxwnd.dll", include_bytes!("../../resources/dxwnd/dxwnd.dll"),
        "73b3f9a9e8ef0c3beb220753320c7f3e28d6e4be8a8459d18da7f2e3a9d09abe"),
];
const PROFILE: &str = "16competitive.ini";
// Present once the player has opened the profile. From then on the profile is theirs: only its
// target is kept pointing at the game.
const EDITED: &str = "profile-edited";
const MAX_PROFILE_BYTES: u64 = 256 * 1024;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// Exported from a working setup and copied as saved.
const SETTINGS: [&str; 45] = [
    "startfolder0=",
    "launchpath0=",
    "cmdline0=",
    "ver0=0",
    "monitorid0=-1",
    "filterid0=0",
    "renderer0=3",
    "coord0=3",
    "flag0=673185824",
    "flagg0=1140850688",
    "flagh0=18",
    "flagi0=136445956",
    "flagj0=4224",
    "flagk0=65536",
    "flagl0=0",
    "flagm0=33554432",
    "flagn0=17825796",
    "flago0=0",
    "flagp0=8192",
    "flagq0=0",
    "flagr0=4194432",
    "flags0=0",
    "flagt0=0",
    "flagu0=0",
    "flagv0=-2147475456",
    "flagw0=1048576",
    "flagx0=0",
    "flagy0=0",
    "tflag0=0",
    "tflagb0=0",
    "dflag0=0",
    "dflagb0=0",
    "posx0=50",
    "posy0=50",
    "sizx0=800",
    "sizy0=600",
    "maxfps0=0",
    "initts0=0",
    "winver0=0",
    "swapeffect0=0",
    "maxddinterface0=7",
    "slowratio0=2",
    "scanline0=0",
    "initresw0=800",
    "initresh0=600",
];

/// A Windows path that can stand alone on one line of an INI file.
///
/// The helper keeps game folders in the long form `\\?\C:\...`, which the tool does not match
/// against a running game, so that prefix is dropped. Network paths stay refused.
fn profile_path(executable: &Path) -> Result<&str, String> {
    let path = executable.to_str().ok_or("Invalid game executable path")?;
    let path = path.strip_prefix(r"\\?\").unwrap_or(path);
    let bytes = path.as_bytes();
    let valid = path.len() <= 259
        && bytes.len() > 7
        && bytes[0].is_ascii_alphabetic()
        && &bytes[1..3] == b":\\"
        && path.to_ascii_lowercase().ends_with(".exe")
        && !path.chars().any(|c| matches!(c, '\r' | '\n' | '"' | '<' | '>' | '|' | '?' | '*' | '\0'));
    if valid { Ok(path) } else { Err("Invalid game executable path".into()) }
}

fn default_profile(executable: &Path) -> Result<String, String> {
    let mut lines = vec!["[window]".to_owned(), "showhelp=NO".into(), "[target]".into(),
        "title0=Counter-Strike 1.3".into(), format!("path0={}", profile_path(executable)?)];
    lines.extend(SETTINGS.iter().map(|line| (*line).to_owned()));
    lines.push(String::new());
    Ok(lines.join("\r\n"))
}

/// The player's own profile with its first target pointed at this executable, or None when the
/// text is not a profile for one.
fn retarget(profile: &str, executable: &Path) -> Result<Option<String>, String> {
    let path = profile_path(executable)?;
    if !profile.lines().any(|line| line.trim_end() == "[target]") { return Ok(None); }
    let mut found = false;
    let lines: Vec<String> = profile.split("\r\n").map(|line| {
        if !found && line.starts_with("path0=") { found = true; format!("path0={path}") } else { line.to_owned() }
    }).collect();
    Ok(found.then(|| lines.join("\r\n")))
}

fn write_checked(directory: &Path) -> Result<(), String> {
    fs::create_dir_all(directory).map_err(|e| e.to_string())?;
    for (name, bytes, hash) in FILES {
        if digest(bytes) != hash { return Err(format!("Bundled {name} changed")); }
        let installed = directory.join(name);
        if fs::read(&installed).is_ok_and(|current| digest(&current) == hash) { continue; }
        let temporary = directory.join(format!("{name}.{}.tmp", std::process::id()));
        fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
        fs::rename(&temporary, &installed).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Writes the profile to run with: the player's own once they have edited it, else the default.
fn write_profile(directory: &Path, executable: &Path, editing: bool) -> Result<(), String> {
    let path = directory.join(PROFILE);
    let marker = directory.join(EDITED);
    let mut profile = None;
    if marker.is_file() && fs::metadata(&path).is_ok_and(|meta| meta.len() <= MAX_PROFILE_BYTES) {
        // The profile is Latin-1; anything else is not one this helper or the editor wrote.
        if let Ok(saved) = fs::read(&path) {
            profile = retarget(&saved.iter().map(|byte| *byte as char).collect::<String>(), executable)?;
        }
    }
    if editing && !marker.is_file() { fs::write(&marker, b"").map_err(|e| e.to_string())?; }
    let profile = match profile { Some(own) => own, None => default_profile(executable)? };
    let bytes: Vec<u8> = profile.chars().map(|c| u8::try_from(c as u32).map_err(|_| "Invalid profile"))
        .collect::<Result<_, _>>()?;
    fs::write(path, bytes).map_err(|e| e.to_string())
}

fn command(directory: &Path) -> Command {
    let mut command = Command::new(directory.join("dxwnd.exe"));
    command.current_dir(directory).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    command
}

/// Asks a running instance to end, its own way, and waits briefly for the request to run.
fn quit(directory: &Path) {
    use std::os::windows::process::CommandExt;
    if !directory.join("dxwnd.exe").is_file() { return; }
    if let Ok(mut child) = command(directory).arg("/E").creation_flags(CREATE_NO_WINDOW).spawn() {
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline && !matches!(child.try_wait(), Ok(Some(_))) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// The fix while a game runs; dropping it ends the background instance.
pub(crate) struct Running { child: Child, directory: PathBuf }

impl Drop for Running {
    fn drop(&mut self) {
        quit(&self.directory);
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline && !matches!(self.child.try_wait(), Ok(Some(_))) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn spawn(directory: &Path, executable: &Path, editing: bool) -> Result<Child, String> {
    use std::os::windows::process::CommandExt;
    write_checked(directory)?;
    // Any earlier instance, including an open editing window, is replaced.
    quit(directory);
    write_profile(directory, executable, editing)?;
    let mut command = command(directory);
    command.arg(format!("/C:{PROFILE}"));
    // /T /X: in the background with no tray icon. /Q: no message boxes. /N: no icon animation.
    if !editing { command.args(["/T", "/X", "/Q", "/N"]).creation_flags(CREATE_NO_WINDOW); }
    command.spawn().map_err(|e| e.to_string())
}

/// Starts the fix for this executable before the game is spawned.
pub(crate) fn start(directory: &Path, executable: &Path) -> Option<Running> {
    match spawn(directory, executable, false) {
        Ok(child) => {
            std::thread::sleep(Duration::from_millis(750));
            Some(Running { child, directory: directory.to_owned() })
        }
        Err(error) => {
            eprintln!("Legacy menu fix unavailable ({error}); starting the game without it");
            None
        }
    }
}

/// Opens the editing window on the profile. Changes the player saves there are kept.
pub(crate) fn edit(directory: &Path, executable: &Path) -> Result<(), String> {
    spawn(directory, executable, true).map(drop)
}

/// Puts the default profile back.
pub(crate) fn reset(directory: &Path) -> Result<(), String> {
    quit(directory);
    for name in [EDITED, PROFILE] {
        match fs::remove_file(directory.join(name)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.to_string()),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_files_are_the_pinned_release() {
        for (name, bytes, hash) in FILES { assert_eq!(digest(bytes), hash, "{name}"); }
    }

    #[test]
    fn profile_names_only_the_executable() {
        let profile = default_profile(Path::new("C:\\Games\\CS 1.3\\hl.exe")).unwrap();
        assert!(profile.contains("\r\npath0=C:\\Games\\CS 1.3\\hl.exe\r\n"));
        assert!(profile.contains("\r\nlaunchpath0=\r\n") && profile.contains("\r\ncmdline0=\r\n"));
        assert!(!profile.contains("connect") && !profile.contains("password"));
        let long = default_profile(Path::new("\\\\?\\C:\\Games\\hl.exe")).unwrap();
        assert!(long.contains("\r\npath0=C:\\Games\\hl.exe\r\n"));
        assert!(default_profile(Path::new("\\\\?\\UNC\\server\\share\\hl.exe")).is_err());
        for bad in ["hl.exe", "C:\\Games\\hl.dll", "C:\\Games\\a\nb\\hl.exe", "\\\\server\\share\\hl.exe"] {
            assert!(default_profile(Path::new(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn edited_profile_keeps_its_settings_and_follows_the_game() {
        let own = default_profile(Path::new("C:\\Old\\hl.exe")).unwrap().replace("flagg0=1140850688", "flagg0=1275199488");
        let moved = retarget(&own, Path::new("C:\\New\\hl.exe")).unwrap().unwrap();
        assert!(moved.contains("\r\npath0=C:\\New\\hl.exe\r\n") && moved.contains("flagg0=1275199488"));
        assert_eq!(retarget("broken", Path::new("C:\\New\\hl.exe")).unwrap(), None);
        assert_eq!(retarget("[target]\r\ntitle0=x\r\n", Path::new("C:\\New\\hl.exe")).unwrap(), None);
    }

    #[test]
    fn default_profile_is_rewritten_until_the_player_edits_it() {
        let directory = std::env::temp_dir().join(format!("16c-menu-fix-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).unwrap();
        let game = Path::new("C:\\Games\\hl.exe");
        let own = default_profile(game).unwrap().replace("flagg0=1140850688", "flagg0=1275199488");
        fs::write(directory.join(PROFILE), &own).unwrap();
        write_profile(&directory, game, false).unwrap();
        assert_eq!(fs::read_to_string(directory.join(PROFILE)).unwrap(), default_profile(game).unwrap());
        write_profile(&directory, game, true).unwrap();
        fs::write(directory.join(PROFILE), &own).unwrap();
        write_profile(&directory, game, false).unwrap();
        assert_eq!(fs::read_to_string(directory.join(PROFILE)).unwrap(), own);
        reset(&directory).unwrap();
        assert!(!directory.join(PROFILE).exists() && !directory.join(EDITED).exists());
        fs::remove_dir_all(directory).unwrap();
    }
}

//! NextClient without our module cannot safely run a startup `+exec`. The engine runs
//! userconfig.cfg right after it loads the player's profile, so one marked block there
//! starts the match file instead. The block and its markers match the desktop launcher's
//! `match-userconfig-handoff.ts`, which also removes one left behind. Only the block is
//! ever added or removed; `config.cfg` is never touched.
use std::{fs, io::Write, path::{Path, PathBuf}};

const BEGIN: &[u8] = b"// 16competitive managed match handoff begin";
const END: &[u8] = b"// 16competitive managed match handoff end";

fn find(bytes: &[u8], part: &[u8], from: usize) -> Option<usize> {
    bytes[from..].windows(part.len()).position(|window| window == part).map(|index| index + from)
}

fn without_block(contents: &[u8]) -> Result<Vec<u8>, String> {
    let mut result = contents.to_vec();
    while let Some(begin) = find(&result, BEGIN, 0) {
        let mut end = find(&result, END, begin).ok_or("Incomplete userconfig handoff")? + END.len();
        if result.get(end) == Some(&b'\r') { end += 1; }
        if result.get(end) == Some(&b'\n') { end += 1; }
        result.drain(begin..end);
    }
    Ok(result)
}

fn read(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
        Ok(metadata) if !metadata.is_file() || metadata.len() > 1024 * 1024 => Err("Unsupported userconfig.cfg".into()),
        Ok(_) => fs::read(path).map(Some).map_err(|error| error.to_string()),
    }
}

fn write(path: &Path, contents: &[u8]) -> Result<(), String> {
    let temporary = path.with_file_name(format!("userconfig.cfg.{}.tmp", uuid::Uuid::new_v4().simple()));
    let result = (|| {
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&temporary)?;
        file.write_all(contents)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary, path)
    })();
    if result.is_err() { let _ = fs::remove_file(&temporary); }
    result.map_err(|error: std::io::Error| error.to_string())
}

/// Removes a block that a crash left behind. Its match file is gone by then.
pub fn remove_stale(game: &Path) -> Result<(), String> {
    let path = game.join("userconfig.cfg");
    let Some(current) = read(&path)? else { return Ok(()) };
    let clean = without_block(&current)?;
    if clean == current { Ok(()) } else { write(&path, &clean) }
}

pub struct Handoff {
    path: PathBuf,
    installed: Vec<u8>,
    created: bool,
}

impl Handoff {
    pub fn prepare(game: &Path, match_file: &str) -> Result<Self, String> {
        if !match_file.ends_with(".cfg")
            || !match_file.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-')) {
            return Err("Invalid match file name".into());
        }
        let path = game.join("userconfig.cfg");
        let existing = read(&path)?;
        let mut installed = without_block(existing.as_deref().unwrap_or_default())?;
        if installed.last().is_some_and(|last| *last != b'\n') { installed.push(b'\n'); }
        installed.extend_from_slice(BEGIN);
        installed.extend_from_slice(format!("\nexec \"{match_file}\"\n").as_bytes());
        installed.extend_from_slice(END);
        installed.push(b'\n');
        write(&path, &installed)?;
        Ok(Self { path, installed, created: existing.is_none() })
    }

    /// Takes out only our block, so edits the player made during the match stay.
    pub fn restore(self) -> Result<(), String> {
        let Some(current) = read(&self.path)? else { return Ok(()) };
        if self.created && current == self.installed {
            return fs::remove_file(&self.path).map_err(|error| error.to_string());
        }
        let clean = without_block(&current)?;
        if clean == current { Ok(()) } else { write(&self.path, &clean) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("16c-userconfig-{name}-{}", uuid::Uuid::new_v4().simple()));
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn runs_the_match_file_and_leaves_player_lines_alone() {
        let root = game("lines");
        let path = root.join("userconfig.cfg");
        fs::write(&path, "bind f1 kill\r\nrate 25000\n").unwrap();
        let handoff = Handoff::prepare(&root, "16competitive_web_0123.cfg").unwrap();
        let active = fs::read_to_string(&path).unwrap();
        assert!(active.starts_with("bind f1 kill\r\nrate 25000\n"));
        assert_eq!(active.matches("exec \"16competitive_web_0123.cfg\"\n").count(), 1);
        fs::write(&path, format!("{active}bind f2 say\n")).unwrap();
        handoff.restore().unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "bind f1 kill\r\nrate 25000\nbind f2 say\n");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn removes_a_file_it_created_and_a_block_left_by_a_crash() {
        let root = game("created");
        let path = root.join("userconfig.cfg");
        Handoff::prepare(&root, "a.cfg").unwrap().restore().unwrap();
        assert!(!path.exists());
        remove_stale(&root).unwrap();
        fs::write(&path, "rate 25000").unwrap();
        drop(Handoff::prepare(&root, "old.cfg").unwrap());
        let handoff = Handoff::prepare(&root, "new.cfg").unwrap();
        let active = fs::read_to_string(&path).unwrap();
        assert!(!active.contains("old.cfg") && active.contains("new.cfg"));
        drop(handoff);
        remove_stale(&root).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "rate 25000\n");
        assert!(Handoff::prepare(&root, "a.cfg\nquit").is_err());
        fs::write(&path, BEGIN).unwrap();
        assert!(Handoff::prepare(&root, "a.cfg").is_err());
        fs::remove_dir_all(root).unwrap();
    }
}

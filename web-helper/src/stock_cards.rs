//! A stock Counter-Strike client reports its local card preference through a session alias.
//! No extra bytes are added to GoldSrc's small connection userinfo buffer.
use crate::settings_bridge::NativePreferences;
use std::{fs, io::Write, path::{Path, PathBuf}};

pub(crate) struct StockCards {
    path: PathBuf,
    name: String,
    contents: String,
    game: &'static str,
    width: u32,
}

fn preferred_width(game: &str, settings: &NativePreferences, viewport_width: Option<u32>) -> Result<u32, String> {
    let (requested, _) = settings.resolution(game)?;
    let width = if settings.kill_cards_enabled {
        viewport_width.unwrap_or_else(|| requested.min(settings.current_display_resolution.width))
    } else { 0 };
    Ok(width)
}

// Use the shipped descriptors when available. Extra viewport widths share the
// same sprite frames and only need small, local WeaponList descriptors.
fn prepare_preference(root: &Path, game: &str, width: u32) -> Result<String, String> {
    let legacy = game == "cs13";
    let widths = if legacy { [400, 512, 640, 800, 1024, 1152, 1280, 1600] }
                 else { [640, 800, 1024, 1152, 1280, 1600, 1680, 1920] };
    if width == 0 { return Ok("16c_card_reply 0\n".into()); }
    if !(320..=16384).contains(&width) { return Err("Invalid HUD width".into()); }
    let (art, directory, prefix, half) = match (legacy, width) {
        (true, 0..640) => ("kc13/s", "kcl13", 's', 56),
        (true, 640..1024) => ("kc13/c", "kcl13", 'c', 80),
        (true, _) => ("kc13/n", "kcl13", 'n', 128),
        (false, _) => ("kc1/c", "kcl", 'c', 128),
    };
    crate::assets::install_stock_cards(root, game, width, prefix)?;
    if widths.contains(&width) { return Ok(format!("16c_card_reply {width}\n")); }
    for row in (0..16).chain(32..37) {
        let rect = format!("16competitive/{art}{row} 0 0 {} 128", width / 2 + half);
        let contents = format!("2\nweapon 320 {rect}\nweapon 640 {rect}\n");
        let name = format!("sprites/16competitive/{directory}/w{width}s{row}.txt");
        let path = crate::assets::game_destination(root, &name)?;
        match fs::symlink_metadata(&path) {
            Ok(meta) if !meta.is_file() => return Err("Invalid HUD descriptor".into()),
            Ok(meta) if meta.len() == contents.len() as u64 && fs::read(&path).map_err(|e| e.to_string())? == contents.as_bytes() => continue,
            Ok(_) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.to_string()),
        }
        crate::native_session::owned_write(&path, contents.as_bytes())?;
    }
    // Earlier servers still consume the ordinary nearest-width preference.
    Ok(format!("16c_cards {width}\n16c_card_reply {width} 1\n"))
}

impl StockCards {
    pub(crate) fn create(root: &Path, game: &'static str, settings: &NativePreferences) -> Result<Self, String> {
        let name = format!("16c_kc_{}.cfg", uuid::Uuid::new_v4().simple());
        let path = root.join(&name);
        // Windows can open WON at a different width than the requested mode.
        let width = if cfg!(windows) { 0 } else { preferred_width(game, settings, None)? };
        let contents = prepare_preference(root, game, width)?;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&path)
            .map_err(|e| e.to_string())?;
        if let Err(e) = file.write_all(contents.as_bytes()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(e.to_string());
        }
        Ok(Self { path, name, contents, game, width })
    }

    pub(crate) fn command(&self) -> String { format!("exec {}", self.name) }

    pub(crate) fn refresh(&mut self, settings: &NativePreferences, viewport_width: Option<u32>) -> Result<(), String> {
        if cfg!(windows) && settings.kill_cards_enabled && viewport_width.is_none() { return Ok(()); }
        let width = preferred_width(self.game, settings, viewport_width)?;
        if self.width == width { return Ok(()); }
        let contents = prepare_preference(self.path.parent().ok_or("Missing game directory")?, self.game, width)?;
        if !self.owned() { return Err("Kill-card session file changed".into()); }
        crate::native_session::owned_write(&self.path, contents.as_bytes())?;
        self.contents = contents;
        self.width = width;
        Ok(())
    }

    fn owned(&self) -> bool {
        fs::symlink_metadata(&self.path).is_ok_and(|m| m.is_file() && m.len() == self.contents.len() as u64)
            && fs::read(&self.path).is_ok_and(|b| b == self.contents.as_bytes())
    }
}
#[cfg(windows)]
pub(crate) fn viewport_width(pid: u32, game: &str) -> Option<u32> {
    use windows_sys::Win32::{Foundation::{HWND, LPARAM, RECT}, UI::WindowsAndMessaging::{EnumWindows, GetClassNameW, GetClientRect, GetWindowThreadProcessId, IsWindowVisible}};
    struct Search { legacy: bool, pid: u32, area: i64, width: u32 }
    unsafe extern "system" fn visit(window: HWND, context: LPARAM) -> i32 {
        unsafe {
            let search = &mut *(context as *mut Search);
            let mut owner = 0;
            GetWindowThreadProcessId(window, &mut owner);
            if owner == search.pid && IsWindowVisible(window) != 0 {
                // WON also owns a separate fixed-size menu window. Only the
                // Half-Life render window reports the gameplay viewport.
                if search.legacy {
                    let mut class = [0u16; 32];
                    let len = GetClassNameW(window, class.as_mut_ptr(), class.len() as i32);
                    if !class[..len as usize].iter().copied().eq("Half-Life".encode_utf16()) {
                        return 1;
                    }
                }
                let mut bounds = RECT::default();
                if GetClientRect(window, &mut bounds) != 0 {
                    let w = bounds.right - bounds.left;
                    let h = bounds.bottom - bounds.top;
                    let area = i64::from(w) * i64::from(h);
                    if (320..=16384).contains(&w) && h >= 240 && area > search.area {
                        search.width = w as u32;
                        search.area = area;
                    }
                }
            }
            1
        }
    }
    let mut search = Search { legacy: game == "cs13", pid, area: 0, width: 0 };
    unsafe { EnumWindows(Some(visit), &mut search as *mut Search as LPARAM); }
    (search.width > 0).then_some(search.width)
}
#[cfg(not(windows))]
pub(crate) fn viewport_width(_: u32, _: &str) -> Option<u32> { None }

impl Drop for StockCards {
    fn drop(&mut self) { if self.owned() { let _ = fs::remove_file(&self.path); } }
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stock_cards_use_the_viewport_width_and_correct_hud_class() {
        let root = std::env::temp_dir().join(format!("16c-card-width-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&root).unwrap();
        assert_eq!(prepare_preference(&root, "cs13", 0).unwrap(), "16c_card_reply 0\n");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 0);
        for width in [400, 512, 640, 800, 1600] {
            assert_eq!(prepare_preference(&root, "cs13", width).unwrap(), format!("16c_card_reply {width}\n"));
        }
        for (game, width, folder, art, rect) in [
            ("cs13", 601, "kcl13", "kc13/s", 356),
            ("cs13", 900, "kcl13", "kc13/c", 530),
            ("cs13", 1366, "kcl13", "kc13/n", 811),
            ("cs16", 1660, "kcl", "kc1/c", 958),
            ("cs16", 2560, "kcl", "kc1/c", 1408),
        ] {
            assert_eq!(prepare_preference(&root, game, width).unwrap(), format!("16c_cards {width}\n16c_card_reply {width} 1\n"));
            let descriptor = root.join(format!("sprites/16competitive/{folder}/w{width}s36.txt"));
            assert!(fs::read_to_string(descriptor).unwrap().contains(&format!("{art}36 0 0 {rect} 128")));
        }
        fs::remove_dir_all(root).unwrap();
    }
}

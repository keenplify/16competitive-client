//! A stock Counter-Strike client reports its local card preference through a session alias.
//! No extra bytes are added to GoldSrc's small connection userinfo buffer.
use crate::settings_bridge::NativePreferences;
use std::{fs, io::Write, path::{Path, PathBuf}};

pub(crate) struct StockCards {
    path: PathBuf,
    name: String,
    contents: String,
    game: &'static str,
}

fn preference(game: &str, settings: &NativePreferences, viewport_width: Option<u32>) -> Result<String, String> {
    let (requested, _) = settings.resolution(game)?;
    let width = if settings.kill_cards_enabled {
        viewport_width.unwrap_or_else(|| requested.min(settings.current_display_resolution.width))
    } else { 0 };
    Ok(format!("16c_card_reply {width}\n"))
}

impl StockCards {
    pub(crate) fn create(root: &Path, game: &'static str, settings: &NativePreferences) -> Result<Self, String> {
        let name = format!("16c_kc_{}.cfg", uuid::Uuid::new_v4().simple());
        let path = root.join(&name);
        let contents = preference(game, settings, None)?;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&path)
            .map_err(|e| e.to_string())?;
        if let Err(e) = file.write_all(contents.as_bytes()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(e.to_string());
        }
        Ok(Self { path, name, contents, game })
    }

    pub(crate) fn command(&self) -> String { format!("exec {}", self.name) }

    pub(crate) fn refresh(&mut self, settings: &NativePreferences, viewport_width: Option<u32>) -> Result<(), String> {
        let contents = preference(self.game, settings, viewport_width)?;
        if self.contents == contents { return Ok(()); }
        if !self.owned() { return Err("Kill-card session file changed".into()); }
        crate::native_session::owned_write(&self.path, contents.as_bytes())?;
        self.contents = contents;
        Ok(())
    }

    fn owned(&self) -> bool {
        fs::symlink_metadata(&self.path).is_ok_and(|m| m.is_file() && m.len() == self.contents.len() as u64)
            && fs::read(&self.path).is_ok_and(|b| b == self.contents.as_bytes())
    }
}
#[cfg(windows)]
pub(crate) fn viewport_width(pid: u32) -> Option<u32> {
    use windows_sys::Win32::{Foundation::{HWND, LPARAM, RECT}, UI::WindowsAndMessaging::{EnumWindows, GetClientRect, GetWindowThreadProcessId, IsWindowVisible}};
    struct Search { pid: u32, area: i64, width: u32 }
    unsafe extern "system" fn visit(window: HWND, context: LPARAM) -> i32 {
        unsafe {
            let search = &mut *(context as *mut Search);
            let mut owner = 0;
            GetWindowThreadProcessId(window, &mut owner);
            if owner == search.pid && IsWindowVisible(window) != 0 {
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
    let mut search = Search { pid, area: 0, width: 0 };
    unsafe { EnumWindows(Some(visit), &mut search as *mut Search as LPARAM); }
    (search.width > 0).then_some(search.width)
}
#[cfg(not(windows))]
pub(crate) fn viewport_width(_: u32) -> Option<u32> { None }

impl Drop for StockCards {
    fn drop(&mut self) { if self.owned() { let _ = fs::remove_file(&self.path); } }
}


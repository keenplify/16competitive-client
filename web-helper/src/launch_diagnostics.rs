//! Bounded, account-scoped failure evidence for browser-launched native games.
use std::{cell::RefCell, fs, path::{Path, PathBuf}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use sha2::{Digest, Sha256};
use serde_json::{json, Value};
use competitive16_web_helper::Connection;
thread_local! {
    static OWNER: RefCell<Option<String>> = const { RefCell::new(None) };
    static INSTALL_CHECK: RefCell<Option<Value>> = const { RefCell::new(None) };
    static INSTALL_ROOT: RefCell<Option<PathBuf>> = const { RefCell::new(None) };
    static EXECUTABLE: RefCell<Option<String>> = const { RefCell::new(None) };
    static CONSOLE: RefCell<Vec<(PathBuf, u64)>> = const { RefCell::new(Vec::new()) };
    static GAME_START: RefCell<Option<(Instant, u128)>> = const { RefCell::new(None) };
    static GAME_EXIT: RefCell<Option<Option<i64>>> = const { RefCell::new(None) };
    static EXIT_REPORTS: RefCell<Vec<Value>> = const { RefCell::new(Vec::new()) };
}
pub fn set_owner(id: Option<&str>) {
    OWNER.with(|slot| *slot.borrow_mut() = id.filter(|id| uuid::Uuid::parse_str(id).is_ok())
        .map(|id| format!("{:x}", Sha256::digest(id.as_bytes()))));
    EXECUTABLE.with(|slot| *slot.borrow_mut() = None);
    INSTALL_ROOT.with(|slot| *slot.borrow_mut() = None);
    INSTALL_CHECK.with(|slot| *slot.borrow_mut() = None);
}
pub fn set_install_root(root: &Path) { INSTALL_ROOT.with(|slot| *slot.borrow_mut() = Some(root.to_owned())); }
pub fn set_executable(name: Option<&str>) {
    EXECUTABLE.with(|slot| *slot.borrow_mut() = name.filter(|name| matches!(*name, "hl.exe" | "cstrike.exe" | "hl_linux")).map(str::to_owned));
}

pub fn record_join_prepared(connection: &Connection) {
    let digest = format!("{:x}", Sha256::digest(connection.join_token.as_bytes()));
    crate::network_log::record("join_token_prepared", json!({
        "matchId": connection.match_id, "fingerprint": &digest[..12],
    }));
    record_join_trace(connection, serde_json::Map::new());
}

fn record_join_trace(connection: &Connection, readback: serde_json::Map<String, Value>) {
    let Some(owner) = OWNER.with(|slot| slot.borrow().clone()) else { return };
    let Ok(directory) = crate::user_config_dir() else { return };
    let Ok(at) = SystemTime::now().duration_since(UNIX_EPOCH) else { return };
    let digest = format!("{:x}", Sha256::digest(connection.join_token.as_bytes()));
    let value = json!({
        "ownerHash": owner, "at": at.as_millis(), "matchId": connection.match_id,
        "prepared": &digest[..12], "readback": readback,
    });
    let _ = crate::native_session::owned_write(
        &directory.join("last-join-token-trace.json"), value.to_string().as_bytes()
    );
}

fn read_game_fingerprints(directory: &Path) -> serde_json::Map<String, Value> {
    use std::io::Read;
    let mut fingerprints = serde_json::Map::new();
    for (stage, filename) in [
        ("initial", "join-token-initial.fp"),
        ("verified", "join-token-verified.fp"),
    ] {
        let path = directory.join(filename);
        if !fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file() && meta.len() <= 12) {
            continue;
        }
        let mut value = String::new();
        if fs::File::open(path).and_then(|file| file.take(13).read_to_string(&mut value)).is_ok()
            && (value == "none" || (value.len() == 12 && value.bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))))
        {
            fingerprints.insert(stage.into(), json!(value));
        }
    }
    fingerprints
}

/// The game reached the assigned server with this match's identity.
pub(crate) fn game_joined(directory: &Path) -> bool {
    read_game_fingerprints(directory).get("verified").is_some_and(|value| value != "none")
}

pub fn record_game_join_readback(directory: &Path, connection: &Connection) {
    let fingerprints = read_game_fingerprints(directory);
    crate::network_log::record("join_token_game_readback", json!({
        "matchId": connection.match_id, "fingerprints": fingerprints,
    }));
    record_join_trace(connection, fingerprints);
}
/// Only remember fixed console locations and their pre-launch lengths.
pub fn record_console(directory: &Path, connection: &Connection, root: &Path, game_mod: &str) -> Result<(), String> {
    let Some(owner) = OWNER.with(|slot| slot.borrow().clone()) else { return Ok(()); };
    if !matches!(game_mod, "cstrike" | "cstrk13") { return Err("Unknown mod directory".into()); }
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "Invalid clock")?.as_millis();
    let paths = [root.join("qconsole.log"), root.join(game_mod).join("qconsole.log")];
    let lengths = paths.each_ref()
        .map(|path| fs::symlink_metadata(path).ok().filter(|m| m.is_file()).map_or(0, |m| m.len()));
    CONSOLE.with(|slot| *slot.borrow_mut() = paths.into_iter().zip(lengths).collect());
    let bytes = serde_json::to_vec(&json!({"ownerHash":owner, "matchId":connection.match_id,
        "at":at,"root":root,"gameMod":game_mod,"lengths":lengths})).map_err(|_| "Invalid console record")?;
    crate::native_session::owned_write(&directory.join("last-match-console.json"), &bytes)
}

pub fn record(directory: &Path, connection: &Connection, failure: &Value) -> Result<(), String> {
    let Some(owner) = OWNER.with(|slot| slot.borrow().clone()) else { return Ok(()); };
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "Invalid diagnostic time")?.as_millis();
    let path = directory.join("native-launch-failure.json");
    if let Ok(meta) = fs::symlink_metadata(&path) {
        if !meta.is_file() || meta.file_type().is_symlink() { return Err("Invalid diagnostic file".into()); }
        #[cfg(windows)] {
            use std::os::windows::fs::MetadataExt;
            if meta.file_attributes() & 0x400 != 0 { return Err("Invalid diagnostic file".into()); }
        }
    }
    let data = json!({"version":1,"ownerHash":owner,"at":at,"matchId":connection.match_id,
        "game":connection.game(),"executable":EXECUTABLE.with(|slot| slot.borrow().clone()),
        "helperVersion":crate::helper_fingerprint(),"failure":failure,
        "installationCheck":INSTALL_CHECK.with(|slot| slot.borrow().clone())});
    let bytes = serde_json::to_vec(&data).map_err(|_| "Invalid diagnostic data")?;
    if bytes.len() > 4096 { return Err("Diagnostic data too large".into()); }
    crate::native_session::owned_write(&path, &bytes)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn game_readback_accepts_fingerprints_only() {
        let dir = std::env::temp_dir().join(format!("16c-join-readback-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        assert!(read_game_fingerprints(&dir).is_empty());
        fs::write(dir.join("join-token-initial.fp"), "none").unwrap();
        fs::write(dir.join("join-token-verified.fp"), "0123456789ab").unwrap();
        assert_eq!(Value::Object(read_game_fingerprints(&dir)), json!({"initial":"none","verified":"0123456789ab"}));
        for invalid in ["secret-token", "0123456789AB", "0123456789abc", ""] {
            fs::write(dir.join("join-token-verified.fp"), invalid).unwrap();
            assert!(!read_game_fingerprints(&dir).contains_key("verified"));
        }
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn web_failure_is_scoped_and_contains_no_connection_secrets() {
        let dir = std::env::temp_dir().join(format!("16c-web-diagnostics-{}", uuid::Uuid::new_v4()));
        let owner = uuid::Uuid::new_v4().to_string();
        set_owner(Some(&owner));
        set_executable(Some("hl.exe"));
        let connection = Connection { game_directory: None, identity_match_id: None,match_id:uuid::Uuid::new_v4().to_string(),mode:"cs13_3v3".into(),
            host:"private-host".into(),port:27015,password:"secret-password".into(),join_token:"secret-token".into(),player_name:"private-name".into()};
        let code = crate::desktop_session::game_spawn_failure(std::io::Error::from_raw_os_error(740));
        record(&dir, &connection, &crate::desktop_session::failure_snapshot(&code)).unwrap();
        let bytes = fs::read_to_string(dir.join("native-launch-failure.json")).unwrap();
        let value: Value = serde_json::from_str(&bytes).unwrap();
        assert_eq!(value["game"], "cs13");
        assert_eq!(value["executable"], "hl.exe");
        assert_eq!(value["failure"]["osError"], 740);
        for secret in [&owner, "private-host", "secret-password", "secret-token", "private-name"] { assert!(!bytes.contains(secret)); }
        set_owner(None);
        record(&dir, &connection, &json!({})).unwrap();
        assert_eq!(fs::read_to_string(dir.join("native-launch-failure.json")).unwrap(), bytes);
        fs::remove_dir_all(dir).unwrap();
    }
}


// Fixed compatibility reasons and a hash of the already inspected DLL only.
// No absolute paths or connection credentials enter report text.
pub(crate) fn install_check(reason: &'static str, client_bytes: Option<&[u8]>) {
    INSTALL_CHECK.with(|slot| *slot.borrow_mut() = Some(json!({
        "reason": reason,
        "clientSha256": client_bytes.map(|bytes| format!("{:x}", Sha256::digest(bytes)))
    })));
}


fn architecture_details() -> Value {
    #[allow(unused_mut)]
    let mut details = json!({"helperBuild":std::env::consts::ARCH});
    #[cfg(windows)] {
        use windows_sys::Win32::System::Threading::{GetCurrentProcess, IsWow64Process2};
        let (mut process, mut native) = (0u16, 0u16);
        if unsafe { IsWow64Process2(GetCurrentProcess(), &mut process, &mut native) } != 0 {
            details["windowsProcessMachine"] = json!(process);
            details["windowsNativeMachine"] = json!(native);
            details["emulated"] = json!(process != 0);
        }
    }
    details
}

fn automatic_payload(connection: &Connection, failure: &Value) -> Option<Value> {
    if failure["code"] != "NATIVE_INSTALL_UNSUPPORTED" { return None; }
    let details = json!({"failure": failure, "game": connection.game(),
        "platform": std::env::consts::OS, "architecture":architecture_details(),
        "installationCheck": INSTALL_CHECK.with(|slot| slot.borrow().clone())});
    Some(json!({
        "matchId":connection.match_id,
        "deduplicationKey":format!("native-install-unsupported:{}:{}",connection.match_id,crate::helper_fingerprint()),
        "description":if failure["launchOutcome"] == "launched_with_fallback" {
            "Automatic compatibility report: game launched without native enhancements (NATIVE_INSTALL_UNSUPPORTED)."
        } else { "Automatic bug report: native game installation compatibility check blocked launch (NATIVE_INSTALL_UNSUPPORTED)." },
        "logs":details.to_string(),
        "clientVersion":crate::helper_fingerprint()
    }))
}

pub(crate) fn report_automatically(api: &str, token: &str, connection: &Connection, failure: &Value) {
    let Some(payload) = automatic_payload(connection, failure) else { return; };
    let root = INSTALL_ROOT.with(|slot| slot.borrow().clone());
    submit_report(api, token, connection.game(), payload, root);
}
pub(crate) fn report_fallback(api: &str, token: &str, connection: &Connection) {
    if !INSTALL_CHECK.with(|slot| slot.borrow().as_ref().is_some_and(|v| v["reason"] == "unrecognized_client_exports")) { return; }
    let Some(payload) = automatic_payload(connection, &json!({"code":"NATIVE_INSTALL_UNSUPPORTED","launchOutcome":"launched_with_fallback","blocking":false})) else { return; };
    let root = INSTALL_ROOT.with(|slot| slot.borrow().clone());
    let (api, token, game) = (api.to_owned(), token.to_owned(), connection.game().to_owned());
    std::thread::spawn(move || submit_report(&api, &token, &game, payload, root));
}
fn submit_report(api: &str, token: &str, game: &str, payload: Value, root: Option<PathBuf>) {
    if competitive16_web_helper::allowed_api_origin(api, cfg!(debug_assertions)).as_deref() != Some(api) { return; }
    let agent = crate::tls::agent_builder().redirects(0).timeout(std::time::Duration::from_secs(5)).build();
    // Same stable key across repeated clicks; backend deduplicates per account.
    for _ in 0..2 {
        match agent.post(&format!("{api}/auth/issue-reports"))
            .set("Authorization", &format!("Bearer {token}"))
            .send_json(payload.clone()) {
            Ok(response) => {
                eprintln!("Automatic native installation issue report submitted");
                if let Some(root) = &root {
                    let report: Value = response.into_json().unwrap_or(Value::Null);
                    if let Some(id) = report["id"].as_str() {
                        if crate::compatibility_report::upload_client_libraries(api, token, id, root, game).is_err() {
                            eprintln!("Automatic client library attachment unavailable");
                        }
                    }
                }
                return;
            },
            Err(ureq::Error::Status(status, _)) if status < 500 && status != 429 => break,
            Err(_) => {},
        }
    }
    eprintln!("Automatic native installation issue report unavailable; local diagnostics retained");
}


#[cfg(test)]
mod automatic_tests {
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener};
    #[test]
    fn unsupported_install_is_reported_with_safe_evidence_and_stable_deduplication() {
        let connection = Connection { game_directory: None, identity_match_id: None,match_id:uuid::Uuid::new_v4().to_string(), mode:"5v5".into(),
            host:"private-host".into(),port:27015,password:"secret-password".into(),join_token:"secret-token".into(),player_name:"private-name".into()};
        install_check("unrecognized_client_exports", Some(b"client fixture"));
        let failure = json!({"code":"NATIVE_INSTALL_UNSUPPORTED"});
        let payload = automatic_payload(&connection, &failure).unwrap();
        assert_eq!(payload, automatic_payload(&connection, &failure).unwrap());
        let fallback = automatic_payload(&connection, &json!({"code":"NATIVE_INSTALL_UNSUPPORTED","launchOutcome":"launched_with_fallback","blocking":false})).unwrap();
        assert!(fallback["description"].as_str().unwrap().contains("game launched"));
        assert!(!fallback["description"].as_str().unwrap().contains("blocked launch"));
        assert!(fallback["logs"].as_str().unwrap().contains("launched_with_fallback"));
        assert!(payload["deduplicationKey"].as_str().unwrap().len() <= 128);
        for secret in ["private-host", "secret-password", "secret-token", "private-name", "client fixture"] {
            assert!(!payload.to_string().contains(secret));
        }
        assert!(payload["logs"].as_str().unwrap().contains("unrecognized_client_exports"));
        assert!(automatic_payload(&connection, &json!({"code":"GAME_SPAWN_FAILED"})).is_none());
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let worker = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket.set_read_timeout(Some(std::time::Duration::from_secs(5))).unwrap();
            let mut received = Vec::new();
            loop {
                let mut bytes = [0; 4096];
                let count = socket.read(&mut bytes).unwrap();
                assert!(count > 0);
                received.extend_from_slice(&bytes[..count]);
                if let Some(end) = received.windows(4).position(|v| v == b"\r\n\r\n") {
                    let headers = String::from_utf8_lossy(&received[..end]).to_lowercase();
                    let length: usize = headers.lines().find_map(|line| line.strip_prefix("content-length: ")).unwrap().parse().unwrap();
                    if received.len() < end + 4 + length { continue; }
                    assert!(headers.starts_with("post /auth/issue-reports "));
                    assert!(headers.contains("authorization: bearer test-auth"));
                    let body: Value = serde_json::from_slice(&received[end+4..end+4+length]).unwrap();
                    assert_eq!(body, payload);
                    break;
                }
            }
            socket.write_all(b"HTTP/1.1 201 Created\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
        });
        report_automatically(&format!("http://{address}"), "test-auth", &connection, &failure);
        worker.join().unwrap();
    }
}

// ---- Game exits during a match ----
//
// When the game closes, the helper tells the service how: the exit code, how
// long it ran and which known connection messages its console showed. The
// service keeps it only while that match is still being played. Only fixed
// codes and numbers are sent, never console text, chat, names or addresses.

const CONSOLE_TAIL: u64 = 64 * 1024;
const MAX_NOTES: usize = 16;
/// Console wording and the code sent for it, first match wins.
const CONNECTION_NOTES: [(&str, &str); 11] = [
    ("connection accepted by", "connection_accepted"),
    ("server # ", "server_info_received"),
    ("timed out", "timed_out"),
    ("reliable channel overflow", "reliable_overflow"),
    ("sz_getspace", "buffer_overflow"),
    ("connection failed", "connection_failed"),
    ("kicked", "kicked"),
    ("dropped", "dropped_by_server"),
    ("host_error", "host_error"),
    ("bad server password", "password_rejected"),
    ("disconnect", "disconnected"),
];

pub(crate) fn note_game_start() {
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |at| at.as_millis());
    GAME_EXIT.with(|slot| *slot.borrow_mut() = None);
    GAME_START.with(|slot| *slot.borrow_mut() = Some((Instant::now(), at)));
}
pub(crate) fn note_game_exit(code: Option<i64>) {
    GAME_EXIT.with(|slot| *slot.borrow_mut() = Some(code));
}

fn connection_notes(console: &str) -> Vec<&'static str> {
    let mut notes: Vec<&'static str> = Vec::new();
    for line in console.lines() {
        // Chat reads "name :  text" and may quote any of these words.
        if line.contains(" :  ") { continue; }
        let line = line.to_ascii_lowercase();
        if let Some((_, note)) = CONNECTION_NOTES.iter().find(|(text, _)| line.contains(text)) {
            if notes.last() != Some(note) { notes.push(note); }
        }
    }
    notes.split_off(notes.len().saturating_sub(MAX_NOTES))
}

/// What this launch wrote to the game's console file, or None without one.
fn console_since_launch(files: &[(PathBuf, u64)]) -> Option<String> {
    use std::io::{Read, Seek, SeekFrom};
    files.iter().find_map(|(path, before)| {
        let meta = fs::symlink_metadata(path).ok().filter(|meta| meta.is_file())?;
        // A shorter file was started again by the game.
        let from = if meta.len() >= *before { *before } else { 0 };
        if meta.len() == from { return None; }
        let mut file = fs::File::open(path).ok()?;
        file.seek(SeekFrom::Start(from.max(meta.len().saturating_sub(CONSOLE_TAIL)))).ok()?;
        let mut bytes = Vec::new();
        file.take(CONSOLE_TAIL).read_to_end(&mut bytes).ok()?;
        Some(String::from_utf8_lossy(&bytes).into_owned())
    })
}

fn exit_payload(connection: &Connection, result: &Result<(), String>, exit: Option<Option<i64>>,
    played: Duration, started_at: u128, console: Option<&str>) -> Value {
    let outcome = match (exit, result) {
        (Some(Some(0)), _) => "closed".to_owned(),
        (Some(Some(_)), _) => "closed_with_error".into(),
        (Some(None), Ok(())) => "closed".into(),
        (Some(None), Err(_)) => "closed_with_error".into(),
        (None, Ok(())) => "stopped_by_helper".into(),
        (None, Err(error)) => crate::desktop_session::failure_snapshot(error)["code"]
            .as_str().unwrap_or("PREPARATION_FAILED").into(),
    };
    let details = json!({"outcome":outcome, "exitCode":exit.flatten(), "playedSeconds":played.as_secs(),
        "startedAt":started_at, "game":connection.game(), "platform":std::env::consts::OS,
        "consoleFound":console.is_some(), "connection":connection_notes(console.unwrap_or_default())});
    json!({
        "matchId":connection.match_id,
        "deduplicationKey":format!("game-exit:{}:{started_at}", connection.match_id),
        "description":format!("Automatic report: the game closed during a match ({outcome}) after {} seconds.", played.as_secs()),
        "logs":details.to_string(),
        "clientVersion":crate::helper_fingerprint()
    })
}

/// Does nothing for an attempt whose game never got going; those have their own reports.
pub(crate) fn queue_exit_report(connection: &Connection, result: &Result<(), String>) {
    let Some((started, at)) = GAME_START.with(|slot| slot.borrow_mut().take()) else { return };
    let exit = GAME_EXIT.with(|slot| slot.borrow_mut().take());
    let console = CONSOLE.with(|slot| console_since_launch(&slot.borrow()));
    let payload = exit_payload(connection, result, exit, started.elapsed(), at, console.as_deref());
    EXIT_REPORTS.with(|slot| slot.borrow_mut().push(payload));
}

/// One short try each. A report is never worth keeping the player waiting.
pub(crate) fn send_exit_reports(api: &str, token: &str) {
    let reports = EXIT_REPORTS.with(|slot| std::mem::take(&mut *slot.borrow_mut()));
    if reports.is_empty() || competitive16_web_helper::allowed_api_origin(api, cfg!(debug_assertions)).as_deref() != Some(api) { return; }
    let agent = crate::tls::agent_builder().redirects(0).timeout(Duration::from_secs(3)).build();
    for report in reports {
        if agent.post(&format!("{api}/auth/issue-reports"))
            .set("Authorization", &format!("Bearer {token}")).send_json(report).is_err() {
            eprintln!("Automatic game exit report unavailable");
            return;
        }
    }
}

#[cfg(test)]
mod exit_tests {
    use super::*;
    fn connection() -> Connection {
        Connection { game_directory: None, identity_match_id: None, match_id: uuid::Uuid::new_v4().to_string(), mode: "cs13_3v3".into(),
            host: "private-host".into(), port: 27015, password: "secret-password".into(), join_token: "secret-token".into(), player_name: "private-name".into() }
    }
    #[test]
    fn a_stuck_join_is_reported_as_codes_without_console_text() {
        let console = "Connection accepted by 10.0.0.1:27041\nBUILD 2006 SERVER (0 CRC)\nServer # 1\n\
            private-name :  he got kicked lol\nsetinfo secret-token\nServer connection timed out.\n";
        let payload = exit_payload(&connection(), &Ok(()), Some(Some(0)), Duration::from_secs(9), 5, Some(console));
        let details: Value = serde_json::from_str(payload["logs"].as_str().unwrap()).unwrap();
        assert_eq!(details["connection"], json!(["connection_accepted", "server_info_received", "timed_out"]));
        assert_eq!((&details["outcome"], &details["playedSeconds"], &details["game"]), (&json!("closed"), &json!(9), &json!("cs13")));
        assert!(payload["deduplicationKey"].as_str().unwrap().starts_with("game-exit:"));
        assert!(payload["deduplicationKey"].as_str().unwrap().len() <= 128);
        for private in ["private-host", "secret-password", "secret-token", "private-name", "10.0.0.1", "lol"] {
            assert!(!payload.to_string().contains(private), "{private}");
        }
    }
    #[test]
    fn outcomes_tell_a_crash_a_stop_and_a_helper_failure_apart() {
        let outcome = |result: Result<(), String>, exit| {
            let payload = exit_payload(&connection(), &result, exit, Duration::ZERO, 1, None);
            let details: Value = serde_json::from_str(payload["logs"].as_str().unwrap()).unwrap();
            assert_eq!(details["consoleFound"], false);
            details["outcome"].as_str().unwrap().to_owned()
        };
        assert_eq!(outcome(Err(crate::match_recovery::REQUIRED.into()), Some(Some(0xC000_0005))), "closed_with_error");
        assert_eq!(outcome(Ok(()), None), "stopped_by_helper");
        assert_eq!(outcome(Err("NATIVE_SESSION_FAILED".into()), None), "NATIVE_SESSION_FAILED");
        assert_eq!(outcome(Err("something with private-host".into()), None), "PREPARATION_FAILED");
    }
    #[test]
    fn only_this_launchs_console_is_read_and_unstarted_games_send_nothing() {
        let dir = std::env::temp_dir().join(format!("16c-exit-console-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("qconsole.log");
        fs::write(&path, "old line\nnew line\n").unwrap();
        assert_eq!(console_since_launch(&[(path.clone(), 9)]).unwrap(), "new line\n");
        assert_eq!(console_since_launch(&[(path.clone(), 18)]), None);
        assert_eq!(console_since_launch(&[(path, 500)]).unwrap(), "old line\nnew line\n");
        fs::remove_dir_all(dir).unwrap();
        queue_exit_report(&connection(), &Ok(()));
        EXIT_REPORTS.with(|slot| assert!(slot.borrow().is_empty()));
        note_game_start();
        queue_exit_report(&connection(), &Ok(()));
        EXIT_REPORTS.with(|slot| assert_eq!(slot.borrow_mut().drain(..).count(), 1));
    }
}

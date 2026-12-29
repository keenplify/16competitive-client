use competitive16_web_helper::Connection;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, OpenOptions},
    io::{Read, Write},
    net::{Ipv4Addr, ToSocketAddrs},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const TICKET_LIFETIME_MS: u128 = 2 * 60 * 60 * 1000;
const MAX_FEED: u64 = 8192;

fn overlay_mode(partner: bool, vgui_supported: bool) -> &'static [u8] {
    if !partner && vgui_supported {
        b"vgui-scoreboard\n"
    } else {
        b"ally-tags\n"
    }
}

fn now_ms() -> Result<u128, String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis())
}

pub(crate) fn owned_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or("Invalid managed session path")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let pending = parent.join(format!(".{}.tmp", Uuid::new_v4()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600).custom_flags(libc::O_NOFOLLOW);
    }
    let mut file = options.open(&pending).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    fs::rename(&pending, path).map_err(|e| e.to_string())
}

struct Feed {
    bytes: Vec<u8>,
    policy: String,
    custom_scoreboard: bool,
}
fn fetch_feed(api: &str, token: &str, match_id: &str) -> Option<Feed> {
    let agent = crate::tls::agent_builder()
        .redirects(0)
        .timeout(Duration::from_secs(5))
        .build();
    let reply = agent
        .get(&format!("{api}/matches/{match_id}/live-scoreboard"))
        .set("Authorization", &format!("Bearer {token}"))
        .set("X-Scoreboard-Utilities", "v1")
        .set("X-Scoreboard-VIP", "v1")
        .set(
            "X-Scoreboard-Substitutes",
            if crate::native_bundle::supports_substitutes() {
                "v1"
            } else {
                "none"
            },
        )
        .call()
        .ok()?;
    let custom_scoreboard = match reply.header("x-custom-scoreboard") {
        None | Some("1") => true,
        Some("0") => false,
        _ => return None,
    };
    let bots = match reply.header("x-scoreboard-bot-tags") {
        None | Some("0") => false,
        Some("1") => true,
        _ => return None,
    };
    let straight = match reply.header("x-scoreboard-round-layout") {
        None | Some("standard") => false,
        Some("straight") => true,
        _ => return None,
    };
    let mut bytes = Vec::new();
    reply
        .into_reader()
        .take(MAX_FEED + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() as u64 > MAX_FEED || !bytes.starts_with(b"#16c-scoreboard-v") {
        return None;
    }
    use sha2::{Digest, Sha256};
    let policy = format!(
        "v1\n{:x}\n{} {}\n",
        Sha256::digest(&bytes),
        u8::from(bots),
        u8::from(straight)
    );
    Some(Feed {
        bytes,
        policy,
        custom_scoreboard,
    })
}

pub struct NativeSession {
    pub directory: PathBuf,
    stop: Arc<AtomicBool>,
    workers: Vec<JoinHandle<()>>,
}

impl NativeSession {
    #[cfg(target_os = "linux")]
    pub fn start(
        config_dir: &Path,
        connection: &Connection,
        api: &str,
        token: &str,
        preferences: &crate::settings_bridge::NativePreferences,
    ) -> Result<Self, String> {
        let id = Uuid::new_v4().to_string();
        let directory = config_dir.join("web-sessions").join(&id);
        Self::start_at(directory, connection, api, token, preferences)
    }

    pub fn start_at(
        directory: PathBuf,
        connection: &Connection,
        api: &str,
        token: &str,
        preferences: &crate::settings_bridge::NativePreferences,
    ) -> Result<Self, String> {
        Self::start_owned(
            directory,
            &connection.match_id,
            &connection.host,
            connection.port,
            &connection.player_name,
            api,
            token,
            preferences,
            (connection.game() == "cs16").then_some(connection),
            None,
        )
    }

    pub fn start_partner_at(
        directory: PathBuf,
        server: &crate::partner::Server,
        api: &str,
        token: &str,
        preferences: &crate::settings_bridge::NativePreferences,
    ) -> Result<Self, String> {
        Self::start_owned(
            directory,
            &server.id,
            &server.host,
            server.port,
            "",
            api,
            token,
            preferences,
            None,
            Some(server.connection_id.clone()),
        )
    }

    fn start_owned(
        directory: PathBuf,
        source_id: &str,
        host: &str,
        port: u16,
        _player: &str,
        api: &str,
        token: &str,
        preferences: &crate::settings_bridge::NativePreferences,
        recovery: Option<&Connection>,
        partner_connection: Option<Option<String>>,
    ) -> Result<Self, String> {
        let id = Uuid::new_v4().to_string();
        fs::create_dir_all(directory.parent().ok_or("Invalid managed session path")?)
            .map_err(|e| e.to_string())?;
        fs::create_dir(&directory).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&directory, fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
        }
        let issued = now_ms()?;
        let expires = issued + TICKET_LIFETIME_MS;
        let setup = (|| -> Result<(), String> {
            let endpoint_ip =
                host.parse::<Ipv4Addr>()
                    .ok()
                    .or_else(|| {
                        (host, port).to_socket_addrs().ok()?.find_map(|address| {
                            match address.ip() {
                                std::net::IpAddr::V4(ip) => Some(ip),
                                _ => None,
                            }
                        })
                    })
                    .ok_or("Match server has no IPv4 endpoint")?;
            owned_write(
                &directory.join("manifest.json"),
                (if partner_connection.is_some() {
                    serde_json::json!({"partnerServerId": source_id})
                } else {
                    serde_json::json!({"matchId": source_id})
                })
                .to_string()
                .as_bytes(),
            )?;
            owned_write(
                &directory.join("server.endpoint"),
                format!("{endpoint_ip}:{}\n", port).as_bytes(),
            )?;
            // Only platform matches opt into the native VGUI2 scoreboard. Partner
            // and ordinary servers retain their own scoreboard.
            owned_write(
                &directory.join("overlay.mode"),
                overlay_mode(
                    partner_connection.is_some(),
                    crate::native_bundle::supports_vgui_scoreboard(),
                ),
            )?;
            if let Some(connection) = recovery {
                let digest = format!("{:x}", Sha256::digest(connection.join_identity().as_bytes()));
                let state = format!("_16c_{}\n{}\n", &digest[..16], connection.join_token);
                owned_write(&directory.join("join-recovery.state"), state.as_bytes())?;
            }
            if partner_connection.is_none() {
                owned_write(&directory.join("match-recovery.policy"), b"v1\n")?;
            }
            if partner_connection.is_none()
                || crate::partner::custom_scoreboard_allowed(api, token, source_id) == Some(false)
            {
                owned_write(&directory.join("scoreboard.partner-disabled"), b"1\n")?;
            }
            crate::native_preferences::initialize(&directory, preferences)?;
            if partner_connection.is_some() && crate::native_bundle::supports_papamovgui2() {
                owned_write(&directory.join("papamovgui2-server.enabled"), b"1\n")?;
            }
            owned_write(&directory.join("scoreboard.visible"), b"0\n")?;
            owned_write(
                &directory.join("session.ticket"),
                format!("v1\n{id}\n{issued}\n{expires}\n").as_bytes(),
            )?;
            owned_write(
                &directory.join("launcher.lease"),
                format!("{id}\n").as_bytes(),
            )
        })();
        if let Err(error) = setup {
            let _ = fs::remove_dir_all(&directory);
            return Err(error);
        }
        let stop = Arc::new(AtomicBool::new(false));
        let heartbeat_stop = Arc::clone(&stop);
        let heartbeat_path = directory.clone();
        let preference_path = crate::native_preferences::live_source().ok();
        let mut last_preferences = serde_json::to_vec(preferences).map_err(|e| e.to_string())?;
        let heartbeat = thread::spawn(move || {
            while !heartbeat_stop.load(Ordering::Relaxed) {
                if now_ms().is_ok_and(|now| now >= expires) {
                    break;
                }
                if owned_write(
                    &heartbeat_path.join("launcher.lease"),
                    format!("{id}\n").as_bytes(),
                )
                .is_err()
                {
                    break;
                }
                if let Some(settings) = preference_path
                    .as_ref()
                    .and_then(|path| crate::native_preferences::read_settings(path).ok())
                {
                    if let Ok(encoded) = serde_json::to_vec(&settings) {
                        if encoded != last_preferences {
                            if crate::native_preferences::refresh(&heartbeat_path, &settings)
                                .is_err()
                            {
                                // A partially applied preference update must not leave a
                                // native session alive without its supervisor.
                                break;
                            }
                            last_preferences = encoded;
                        }
                    }
                }
                for _ in 0..10 {
                    if heartbeat_stop.load(Ordering::Relaxed) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
            heartbeat_stop.store(true, Ordering::Relaxed);
            let _ = owned_write(&heartbeat_path.join("launcher.stopped"), b"1\n");
            let _ = fs::remove_file(heartbeat_path.join("launcher.lease"));
            let _ = fs::remove_file(heartbeat_path.join("session.ticket"));
        });
        let feed_stop = Arc::clone(&stop);
        let feed_path_root = directory.clone();
        let api = api.to_owned();
        let token = token.to_owned();
        let match_id = source_id.to_owned();
        let feed = thread::spawn(move || {
            let feed_path =
                feed_path_root.join("game/cstrike/addons/amxmodx/data/16c_scoreboard.tsv");
            let mut next_authorization_check = Instant::now() + Duration::from_secs(15);
            while !feed_stop.load(Ordering::Relaxed) {
                if now_ms().is_ok_and(|now| now >= expires) {
                    break;
                }
                if Instant::now() >= next_authorization_check {
                    next_authorization_check = Instant::now() + Duration::from_secs(15);
                    if partner_connection.is_some() {
                        match crate::partner::custom_scoreboard_allowed(&api, &token, &match_id) {
                            Some(true) => {
                                let _ = fs::remove_file(
                                    feed_path_root.join("scoreboard.partner-disabled"),
                                );
                            }
                            Some(false) => {
                                let _ = owned_write(
                                    &feed_path_root.join("scoreboard.partner-disabled"),
                                    b"1\n",
                                );
                            }
                            None => {} // Keep the last known partner preference during network failures.
                        }
                        if let Ok(settings) = crate::native_preferences::live_settings() {
                            let _ = crate::native_preferences::refresh(&feed_path_root, &settings);
                        }
                    }
                    let revoked = if let Some(connection) = &partner_connection {
                        !crate::partner::authorized(
                            &api,
                            &token,
                            &match_id,
                            connection.as_deref(),
                            now_ms().is_ok_and(|now| now < issued + 120_000),
                        )
                    } else {
                        crate::session_authorization::check(&api, &token, &match_id)
                            == crate::session_authorization::Authorization::Revoked
                    };
                    if revoked {
                        feed_stop.store(true, Ordering::Relaxed);
                        break;
                    }
                }
                if let Some(snapshot) = if partner_connection.is_none() {
                    fetch_feed(&api, &token, &match_id)
                } else {
                    None
                } {
                    if snapshot.custom_scoreboard {
                        let _ = fs::remove_file(feed_path_root.join("scoreboard.partner-disabled"));
                    } else {
                        let _ = owned_write(
                            &feed_path_root.join("scoreboard.partner-disabled"),
                            b"1\n",
                        );
                    }
                    if let Ok(settings) = crate::native_preferences::live_settings() {
                        let _ = owned_write(
                            &feed_path_root.join("scoreboard.disabled"),
                            if settings.custom_scoreboard_enabled.unwrap_or(snapshot.custom_scoreboard) {
                                b"0\n"
                            } else {
                                b"1\n"
                            },
                        );
                    }
                    // Bind policy and feed so asynchronous readers never apply
                    // one match revision's visibility/layout to another.
                    if owned_write(
                        &feed_path_root.join("scoreboard.policy"),
                        snapshot.policy.as_bytes(),
                    )
                    .is_ok()
                    {
                        let _ = owned_write(&feed_path, &snapshot.bytes);
                    } else {
                        let _ = fs::remove_file(&feed_path);
                    }
                } else {
                    let _ = fs::remove_file(&feed_path);
                }
                for _ in 0..5 {
                    if feed_stop.load(Ordering::Relaxed) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
            let _ = fs::remove_file(&feed_path);
        });
        Ok(Self {
            directory,
            stop,
            workers: vec![heartbeat, feed],
        })
    }

    pub fn start_stickers(&mut self, root: &Path, api: &str, token: &str, match_id: &str) {
        let root = root.to_owned();
        let session = self.directory.clone();
        let (api, token, match_id) = (api.to_owned(), token.to_owned(), match_id.to_owned());
        let stop = self.stop.clone();
        self.workers.push(std::thread::spawn(move || {
            if let Err(error) = crate::stickers::prepare(&root, &session, &api, &token, &match_id, &stop) {
                eprintln!("[Stickers] Optional preparation failed: {}", crate::desktop_session::failure_code(&error));
            }
        }));
    }

    pub fn start_music(&mut self, root: &Path, api: &str, token: &str, match_id: &str) {
        self.workers.push(crate::music::start(
            root.to_path_buf(),
            self.directory.clone(),
            api.into(),
            token.into(),
            match_id.into(),
            self.stop.clone(),
        ));
    }

    pub fn recovery_requested(&self) -> bool {
        self.is_active()
            && fs::File::open(self.directory.join("match-recovery.requested"))
                .ok()
                .and_then(|file| {
                    let mut bytes = Vec::new();
                    file.take(4).read_to_end(&mut bytes).ok()?;
                    Some(bytes == b"v1\n")
                })
                .unwrap_or(false)
    }

    pub fn is_active(&self) -> bool {
        !self.stop.load(Ordering::Relaxed)
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        for worker in self.workers.drain(..) {
            let _ = worker.join();
        }
    }

    pub fn write_nextclient_handoff(
        &self,
        connection: &Connection,
        join_key: &str,
    ) -> Result<(), String> {
        if !join_key.starts_with("_16c_") || join_key.len() != 21 {
            return Err("Invalid NextClient join key".into());
        }
        for (name, value) in [
            ("player.name", format!("{}\n", connection.player_name)),
            ("join.key", format!("{join_key}\n")),
            ("join.cleanup", "\n".into()),
            ("join.token", format!("{}\n", connection.join_token)),
            ("server.password", format!("{}\n", connection.password)),
            ("texture.size", "512\n".into()),
            ("fast-switch.preference", "inherit\n".into()),
        ] {
            let path = self.directory.join(name);
            let mut options = OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600).custom_flags(libc::O_NOFOLLOW);
            }
            let mut file = options.open(&path).map_err(|e| e.to_string())?;
            file.write_all(value.as_bytes())
                .map_err(|e| e.to_string())?;
            file.sync_all().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn cleanup(&self) -> Result<(), String> {
        match fs::remove_dir_all(&self.directory) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

impl Drop for NativeSession {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use competitive16_web_helper::Connection;
    use std::net::TcpListener;

    // A session flushes several files to disk before its first request, and a busy
    // disk can hold that up for many seconds. Only a missing request is a failure.
    const ARRIVAL: std::time::Duration = std::time::Duration::from_secs(60);

    #[test]
    fn stickers_do_not_hold_up_game_start_when_the_recipe_service_fails() {
        use std::io::Write;
        use std::time::{Duration, Instant};
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let api = format!("http://{}", listener.local_addr().unwrap());
        let directory = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let mut session = NativeSession {
            directory: directory.clone(), workers: Vec::new(), stop: Arc::default(),
        };
        session.start_stickers(&directory, &api, "token", "test-match");
        // The launch thread can continue while the worker still awaits a response.
        let deadline = Instant::now() + ARRIVAL;
        let mut socket = loop {
            match listener.accept() {
                Ok((socket, _)) => break socket,
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock && Instant::now() < deadline =>
                    std::thread::sleep(Duration::from_millis(10)),
                Err(e) => panic!("Sticker worker did not request recipes: {e}"),
            }
        };
        socket.write_all(b"HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
        drop(socket);
        session.stop();
        assert!(!directory.exists());
    }

    #[test]
    fn only_supported_platform_matches_select_vgui() {
        assert_eq!(overlay_mode(false, true), b"vgui-scoreboard\n");
        assert_eq!(overlay_mode(false, false), b"ally-tags\n");
        assert_eq!(overlay_mode(true, true), b"ally-tags\n");
        assert_eq!(overlay_mode(true, false), b"ally-tags\n");
    }

    #[test]
    fn managed_session_uses_fixed_ticket_and_authenticated_feed() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let feed = b"#16c-scoreboard-v16\tde_dust2\n".to_vec();
        let server = thread::spawn(move || {
            let deadline = std::time::Instant::now() + ARRIVAL;
            loop {
                if let Ok((mut socket, _)) = listener.accept() {
                    socket.set_nonblocking(false).unwrap();
                    socket
                        .set_read_timeout(Some(Duration::from_secs(2)))
                        .unwrap();
                    let mut request = [0u8; 2048];
                    let count = socket.read(&mut request).unwrap();
                    let request = String::from_utf8_lossy(&request[..count]).to_ascii_lowercase();
                    assert!(request.contains("/matches/"));
                    assert!(request.contains("authorization: bearer test-token"));
                    let header = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nX-Scoreboard-Bot-Tags: 1\r\nX-Scoreboard-Round-Layout: straight\r\nConnection: close\r\n\r\n",
                        feed.len()
                    );
                    socket.write_all(header.as_bytes()).unwrap();
                    socket.write_all(&feed).unwrap();
                    return feed;
                }
                assert!(
                    std::time::Instant::now() < deadline,
                    "feed request did not arrive"
                );
                thread::sleep(Duration::from_millis(10));
            }
        });
        let connection = Connection { game_directory: None, identity_match_id: Some(Uuid::new_v4().to_string()),
            match_id: Uuid::new_v4().to_string(),
            mode: "5v5".into(),
            host: "127.0.0.1".into(),
            port: 27015,
            password: "example".into(),
            join_token: "a".repeat(32),
            player_name: "Test".into(),
        };
        let directory = std::env::temp_dir().join(format!("16c-native-session-{}", Uuid::new_v4()));
        let mut session = NativeSession::start_at(
            directory.clone(),
            &connection,
            &format!("http://127.0.0.1:{port}"),
            "test-token",
            &crate::settings_bridge::NativePreferences::default(),
        )
        .unwrap();
        assert_eq!(
            fs::read(directory.join("overlay.mode")).unwrap(),
            overlay_mode(false, crate::native_bundle::supports_vgui_scoreboard())
        );
        let digest = format!("{:x}", Sha256::digest(connection.join_identity().as_bytes()));
        assert_eq!(fs::read_to_string(directory.join("join-recovery.state")).unwrap(),
            format!("_16c_{}\n{}\n", &digest[..16], connection.join_token));
        let ticket = fs::read_to_string(directory.join("session.ticket")).unwrap();
        let fields: Vec<_> = ticket.lines().collect();
        assert_eq!(fields[0], "v1");
        assert_eq!(
            fields[3].parse::<u128>().unwrap() - fields[2].parse::<u128>().unwrap(),
            TICKET_LIFETIME_MS
        );
        let expected = server.join().unwrap();
        let feed_path = directory.join("game/cstrike/addons/amxmodx/data/16c_scoreboard.tsv");
        let deadline = std::time::Instant::now() + ARRIVAL;
        while !feed_path.exists() && std::time::Instant::now() < deadline {
            thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(fs::read(feed_path).unwrap(), expected);
        use sha2::{Digest, Sha256};
        assert_eq!(
            fs::read_to_string(directory.join("scoreboard.policy")).unwrap(),
            format!("v1\n{:x}\n1 1\n", Sha256::digest(&expected))
        );
        assert!(!directory.join("kill-cards.state").exists());
        session.stop();
        assert!(!directory.join("session.ticket").exists());
        assert!(!directory.join("launcher.lease").exists());
        session.cleanup().unwrap();
    }
}

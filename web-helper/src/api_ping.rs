//! A small request to the API every few seconds while the helper is using it.
//!
//! It does three things for a player on a network that loses connections:
//!
//! - The connection that reads share (`tls::api_agent`) stays in use, so a router
//!   or VPN does not drop it for being idle and the next real request has no new
//!   connection to open.
//! - A route that stopped working is noticed by the ping, not by the player's
//!   click: the relays of the host, if it has any, go first from then on.
//! - While the relays are in use, the direct route is tried on the side. It has to
//!   work a few times in a row before the helper goes back to it, because such a
//!   network typically works one minute and fails the next.
//!
//! Pinging starts with the first request to an API origin and stops once the
//! helper has not used that origin for a while.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const PATH: &str = "/health";
const EVERY: Duration = Duration::from_secs(25);
const TIMEOUT: Duration = Duration::from_secs(8);
/// Pinging stops this long after the helper's last own request to the origin.
const IDLE: Duration = Duration::from_secs(600);
/// The API origins are few; anything past this is not pinged.
const MOST_ORIGINS: usize = 4;
/// Direct connections in a row that must work before the relays are dropped.
const DIRECT_IN_A_ROW: u8 = 3;

/// Origin to the time of the helper's last own request to it.
fn watched() -> &'static Mutex<HashMap<String, Instant>> {
    static WATCHED: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();
    WATCHED.get_or_init(Default::default)
}

/// The API origin of a request that is not itself a ping.
fn origin_of(url: &str) -> Option<String> {
    let url = url::Url::parse(url).ok()?;
    if url.path() == PATH {
        return None;
    }
    let origin = url.origin().ascii_serialization();
    let allowed =
        competitive16_web_helper::allowed_api_origin(&origin, cfg!(debug_assertions))?;
    (allowed == origin).then_some(origin)
}

/// Called for every request the helper makes.
pub(crate) fn used(url: &str) {
    // Tests answer from servers that count their requests.
    if cfg!(test) {
        return;
    }
    let Some(origin) = origin_of(url) else {
        return;
    };
    let Ok(mut watched) = watched().lock() else {
        return;
    };
    if let Some(last) = watched.get_mut(&origin) {
        *last = Instant::now();
        return;
    }
    if watched.len() >= MOST_ORIGINS {
        return;
    }
    watched.insert(origin.clone(), Instant::now());
    drop(watched);
    let started = std::thread::Builder::new()
        .name("api-ping".into())
        .spawn({
            let origin = origin.clone();
            move || watch(&origin)
        });
    if started.is_err() {
        if let Ok(mut watched) = self::watched().lock() {
            watched.remove(&origin);
        }
    }
}

/// False once the origin has been idle: it is forgotten in the same step, so a
/// later request starts a new watcher.
fn still_used(origin: &str) -> bool {
    let Ok(mut watched) = watched().lock() else {
        return false;
    };
    if watched.get(origin).is_some_and(|last| last.elapsed() < IDLE) {
        return true;
    }
    watched.remove(origin);
    false
}

fn watch(origin: &str) {
    let url = format!("{origin}{PATH}");
    let mut direct = Direct::default();
    loop {
        std::thread::sleep(EVERY);
        if !still_used(origin) {
            return;
        }
        if !reaches(&crate::tls::api_agent(), &url) {
            // A timeout during the TLS handshake counts too, not only a refused connection.
            crate::api_relay::connection_failed(&url);
        }
        if !crate::api_relay::on_relays(&url) {
            direct = Direct::default();
            continue;
        }
        // A new connection every time: the question is whether new ones get through.
        let agent = ureq::AgentBuilder::new()
            .tls_config(crate::tls::config())
            .resolver(crate::dns_fallback::resolve_direct)
            .build();
        if direct.checked(reaches(&agent, &url)) {
            crate::api_relay::recovered(&url);
            crate::network_log::record("api_direct_again", serde_json::json!({"origin": origin}));
        } else if direct.in_a_row == 0 {
            crate::api_relay::connection_failed(&url);
        }
    }
}

/// Whether the server answered at all. An error status is still an answer.
fn reaches(agent: &ureq::Agent, url: &str) -> bool {
    match agent.get(url).timeout(TIMEOUT).call() {
        Ok(answer) => {
            // Read to the end, or the connection is not kept.
            let _ = answer.into_string();
            true
        }
        Err(ureq::Error::Status(..)) => true,
        Err(ureq::Error::Transport(_)) => false,
    }
}

#[derive(Default)]
struct Direct {
    in_a_row: u8,
}

impl Direct {
    /// Takes one result of trying the direct route; true when it can be used again.
    fn checked(&mut self, reached: bool) -> bool {
        if !reached {
            self.in_a_row = 0;
            return false;
        }
        self.in_a_row += 1;
        if self.in_a_row < DIRECT_IN_A_ROW {
            return false;
        }
        self.in_a_row = 0;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_api_origins_are_pinged_and_a_ping_does_not_count_as_use() {
        assert_eq!(
            origin_of("https://16competitive.papamo.dev/skins/assets/manifest?x=1").as_deref(),
            Some("https://16competitive.papamo.dev")
        );
        assert_eq!(origin_of("https://16competitive.papamo.dev/health"), None);
        assert_eq!(origin_of("https://fastdl-16competitive.papamo.dev/fastdl/a.wad"), None);
        assert_eq!(origin_of("https://1.1.1.1/dns-query"), None);
        assert_eq!(origin_of("http://mirror.16competitive.papamo.dev:2052/a.wad"), None);
        assert_eq!(origin_of("not a url"), None);
    }

    #[test]
    fn the_direct_route_must_work_several_times_in_a_row() {
        let mut direct = Direct::default();
        assert!(!direct.checked(true));
        assert!(!direct.checked(true));
        assert!(!direct.checked(false));
        assert!(!direct.checked(true));
        assert!(!direct.checked(true));
        assert!(direct.checked(true));
        // And the count starts again.
        assert!(!direct.checked(true));
    }

    #[test]
    fn any_answer_counts_as_reached_and_no_answer_does_not() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            for answer in ["200 OK", "503 Service Unavailable"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buffer = [0; 2048];
                let _ = stream.read(&mut buffer).unwrap();
                let answer =
                    format!("HTTP/1.1 {answer}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                stream.write_all(answer.as_bytes()).unwrap();
            }
        });
        let agent = ureq::AgentBuilder::new().build();
        let url = format!("http://{address}/health");
        assert!(reaches(&agent, &url));
        assert!(reaches(&agent, &url));
        server.join().unwrap();
        // The listener is gone now.
        assert!(!reaches(&agent, &url));
    }
}

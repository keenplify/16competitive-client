//! Game files from a server near the player.
//!
//! The asset files are large and the API server is one small machine far from
//! many players. A mirror is any host that serves the same files, by their game
//! path, over plain HTTP on `MIRROR_PORT`: `http://<mirror>:2052/<asset path>`.
//! Nothing is trusted from it. The list of files and their SHA-256 hashes still
//! comes from the API over TLS, every downloaded file is checked against its
//! hash by the caller, and no token is ever sent to a mirror. A file that a
//! mirror does not have, or gets wrong, is downloaded from the API as before.
//!
//! The mirrors of `example.dev` are the A records of `mirror.example.dev`, so
//! they can be changed without a helper release, and a host without that record
//! has none. A mirror is used only when a connection to it opens faster than one
//! to the API itself, which is how a player gets the mirror that is near them.

use std::io::Read;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::time::{Duration, Instant};

pub(crate) const MIRROR_PORT: u16 = 2052;
const PROBE_TIMEOUT: Duration = Duration::from_millis(400);
const ORIGIN_PROBE_TIMEOUT: Duration = Duration::from_millis(1500);
/// After this many failed downloads the rest of the files come from the API.
const MAX_FAILURES: u32 = 3;

pub(crate) struct Mirror {
    base: url::Url,
    agent: ureq::Agent,
    failures: u32,
}

fn connect_time(address: SocketAddr, timeout: Duration) -> Option<Duration> {
    let started = Instant::now();
    TcpStream::connect_timeout(&address, timeout).ok()?;
    Some(started.elapsed())
}

/// The mirror to use: the fastest one, if it is faster than the API. An API
/// that cannot be reached at all loses to any mirror that can.
fn pick(mirrors: &[(Ipv4Addr, Option<Duration>)], origin: Option<Duration>) -> Option<Ipv4Addr> {
    let (ip, time) = mirrors
        .iter()
        .filter_map(|(ip, time)| time.map(|time| (*ip, time)))
        .min_by_key(|(_, time)| *time)?;
    origin.is_none_or(|origin| time < origin).then_some(ip)
}

fn mirror_at(address: SocketAddr) -> Option<Mirror> {
    let base = url::Url::parse(&format!("http://{address}/")).ok()?;
    // Plain HTTP to an address: no name lookup, no TLS, and none of the API's headers.
    let agent = ureq::AgentBuilder::new()
        .redirects(0)
        .timeout_connect(Duration::from_secs(3))
        .timeout_read(Duration::from_secs(12))
        .build();
    Some(Mirror { base, agent, failures: 0 })
}

/// Looks for a mirror of the API at `origin` that is nearer than the API.
pub(crate) fn choose(origin: &str) -> Option<Mirror> {
    let url = url::Url::parse(origin).ok()?;
    if url.scheme() != "https" || url.port_or_known_default() != Some(443) {
        return None;
    }
    let url::Host::Domain(host) = url.host()? else {
        return None;
    };
    let host = host.to_ascii_lowercase();
    if host == "localhost" {
        return None;
    }
    let started = Instant::now();
    let mirrors = crate::api_relay::look_up(&format!("mirror.{host}"), MIRROR_PORT);
    if mirrors.is_empty() {
        return None;
    }
    let timed: Vec<(Ipv4Addr, Option<Duration>)> = mirrors
        .iter()
        .map(|ip| (*ip, connect_time(SocketAddr::new(IpAddr::V4(*ip), MIRROR_PORT), PROBE_TIMEOUT)))
        .collect();
    let origin_time = crate::dns_fallback::resolve(&format!("{host}:443"))
        .ok()
        .and_then(|addresses| addresses.into_iter().next())
        .and_then(|address| connect_time(address, ORIGIN_PROBE_TIMEOUT));
    let chosen = pick(&timed, origin_time);
    crate::network_log::record(
        "asset_mirror",
        serde_json::json!({
            "host": host,
            "mirrors": timed.len(),
            "reachable": timed.iter().filter(|(_, time)| time.is_some()).count(),
            "fastestMs": timed.iter().filter_map(|(_, time)| *time).min().map(|time| time.as_millis() as u64),
            "originMs": origin_time.map(|time| time.as_millis() as u64),
            "used": chosen.is_some(),
            "elapsedMs": started.elapsed().as_millis() as u64,
        }),
    );
    mirror_at(SocketAddr::new(IpAddr::V4(chosen?), MIRROR_PORT))
}

impl Mirror {
    /// The bytes of the file at a game path, or nothing: the caller checks them
    /// and falls back to the API.
    pub(crate) fn get(&mut self, path: &str, max: u64) -> Option<Vec<u8>> {
        if self.failures >= MAX_FAILURES {
            return None;
        }
        let mut url = self.base.clone();
        url.set_path(path);
        let response = match self.agent.get(url.as_str()).call() {
            Ok(response) => response,
            // A mirror need not hold every file.
            Err(ureq::Error::Status(404, _)) => return None,
            Err(_) => {
                self.failures += 1;
                return None;
            }
        };
        let mut bytes = Vec::new();
        let read = response.into_reader().take(max + 1).read_to_end(&mut bytes);
        if read.is_err() || bytes.len() as u64 > max {
            self.failures += 1;
            return None;
        }
        Some(bytes)
    }

    /// Called when a file from the mirror was not the one the API listed.
    pub(crate) fn wrong_file(&mut self) {
        self.failures += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    fn ms(value: u64) -> Option<Duration> {
        Some(Duration::from_millis(value))
    }

    #[test]
    fn the_nearest_mirror_is_used_only_when_it_beats_the_api() {
        let near = Ipv4Addr::new(203, 0, 113, 1);
        let far = Ipv4Addr::new(203, 0, 113, 2);
        let mirrors = [(far, ms(250)), (near, ms(20))];
        assert_eq!(pick(&mirrors, ms(60)), Some(near));
        assert_eq!(pick(&mirrors, ms(5)), None);
        assert_eq!(pick(&mirrors, ms(20)), None);
        // The API does not answer: any mirror that does is better.
        assert_eq!(pick(&mirrors, None), Some(near));
        assert_eq!(pick(&[(near, None), (far, None)], ms(60)), None);
        assert_eq!(pick(&[], None), None);
    }

    /// Answers each connection with the next response, then closes.
    fn serve(responses: Vec<&'static [u8]>) -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for response in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0; 2048];
                let read = stream.read(&mut request).unwrap();
                let request = String::from_utf8_lossy(&request[..read]).to_ascii_lowercase();
                assert!(request.starts_with("get /models/16competitive/ak47/abc/view.mdl "), "{request}");
                assert!(!request.contains("authorization"), "{request}");
                stream.write_all(response).unwrap();
            }
        });
        address
    }

    const PATH: &str = "models/16competitive/ak47/abc/view.mdl";

    #[test]
    fn a_file_is_read_without_a_token_and_a_missing_one_is_not_a_failure() {
        let address = serve(vec![
            b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\nConnection: close\r\n\r\nIDST",
            b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        ]);
        let mut mirror = mirror_at(address).unwrap();
        assert_eq!(mirror.get(PATH, 1024).as_deref(), Some(&b"IDST"[..]));
        assert_eq!(mirror.get(PATH, 1024), None);
        assert_eq!(mirror.failures, 0);
    }

    #[test]
    fn a_mirror_that_keeps_failing_is_left_alone() {
        let address = serve(vec![
            b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\nConnection: close\r\n\r\ntoo long",
            b"HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        ]);
        let mut mirror = mirror_at(address).unwrap();
        assert_eq!(mirror.get(PATH, 4), None);
        assert_eq!(mirror.get(PATH, 4), None);
        mirror.wrong_file();
        assert_eq!(mirror.failures, MAX_FAILURES);
        // No third connection is made: the test server would have nothing to answer.
        assert_eq!(mirror.get(PATH, 4), None);
    }
}

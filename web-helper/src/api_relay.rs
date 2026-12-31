//! A second way to a server for a player whose network loses the direct one.
//!
//! The API has one public address. Some ISPs and VPN exits drop connections to
//! it while the rest of the internet works: the helper then times out although
//! the server is healthy. A relay is a host on another network that passes TLS
//! connections through to the same server, untouched: the certificate is still
//! the server's own and is checked against the host name as always.
//!
//! The relays of `example.dev` are the A records of `relay.example.dev`, so they
//! can be added, moved or removed without a helper release. Nothing changes for
//! a host until a connection to it has failed: only then, and for a while, its
//! relays are tried before the direct address. A host without that record keeps
//! its direct addresses alone.

use std::collections::HashMap;
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Where a relay listens. It forwards to port 443 of the server.
const RELAY_PORT: u16 = 2053;
const HTTPS_PORT: u16 = 443;
/// How long the relays stay first after a failed connection.
const FAILING_FOR: Duration = Duration::from_secs(600);
/// How long an answer about a host's relays is kept, also "it has none".
const RELAYS_FOR: Duration = Duration::from_secs(600);

fn failing() -> &'static Mutex<HashMap<String, Instant>> {
    static FAILING: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();
    FAILING.get_or_init(Default::default)
}

type Relays = HashMap<String, (Vec<Ipv4Addr>, Instant)>;

fn relays() -> &'static Mutex<Relays> {
    static RELAYS: OnceLock<Mutex<Relays>> = OnceLock::new();
    RELAYS.get_or_init(Default::default)
}

/// The host of an `https` URL on the default port, when it is a name.
fn relayed_host(url: &str) -> Option<String> {
    let url = url::Url::parse(url).ok()?;
    if url.scheme() != "https" || url.port_or_known_default() != Some(HTTPS_PORT) {
        return None;
    }
    match url.host()? {
        url::Host::Domain(host) if !host.eq_ignore_ascii_case("localhost") => {
            Some(host.to_ascii_lowercase())
        }
        _ => None,
    }
}

/// Called for a request that never got a connection.
pub(crate) fn connection_failed(url: &str) {
    let Some(host) = relayed_host(url) else {
        return;
    };
    if let Ok(mut failing) = failing().lock() {
        failing.insert(host, Instant::now() + FAILING_FOR);
    }
}

/// Called when new direct connections to the host work again.
pub(crate) fn recovered(url: &str) {
    let Some(host) = relayed_host(url) else {
        return;
    };
    if let Ok(mut failing) = failing().lock() {
        failing.remove(&host);
    }
}

/// Whether requests to this URL go through a relay first at the moment.
pub(crate) fn on_relays(url: &str) -> bool {
    relayed_host(url).is_some_and(|host| is_failing(&host) && !relays_of(&host).is_empty())
}

fn is_failing(host: &str) -> bool {
    failing()
        .lock()
        .is_ok_and(|failing| failing.get(host).is_some_and(|until| *until > Instant::now()))
}

fn public(ip: &Ipv4Addr) -> bool {
    !(ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast())
}

/// The public IPv4 addresses of a name, from the system resolver or, when that
/// gives nothing, from DNS over HTTPS.
pub(crate) fn look_up(name: &str, port: u16) -> Vec<Ipv4Addr> {
    let mut found: Vec<Ipv4Addr> = (name, port)
        .to_socket_addrs()
        .map(|addresses| {
            addresses
                .filter_map(|address| match address.ip() {
                    IpAddr::V4(ip) if public(&ip) => Some(ip),
                    _ => None,
                })
                .collect()
        })
        .unwrap_or_default();
    if found.is_empty() {
        // The system resolver may be the broken part.
        found = crate::dns_fallback::fallback(name)
            .map(|(addresses, _)| addresses)
            .unwrap_or_default();
    }
    found.dedup();
    found
}

fn relays_of(host: &str) -> Vec<Ipv4Addr> {
    if let Ok(relays) = relays().lock() {
        if let Some((addresses, until)) = relays.get(host) {
            if *until > Instant::now() {
                return addresses.clone();
            }
        }
    }
    let started = Instant::now();
    let found = look_up(&format!("relay.{host}"), RELAY_PORT);
    crate::network_log::record(
        "api_relay",
        serde_json::json!({
            "host": host,
            "relays": found.len(),
            "elapsedMs": started.elapsed().as_millis() as u64,
        }),
    );
    if let Ok(mut relays) = relays().lock() {
        relays.insert(host.to_owned(), (found.clone(), Instant::now() + RELAYS_FOR));
    }
    found
}

/// The relays first, then the direct addresses: the HTTP client tries them in turn.
fn ordered(relays: &[Ipv4Addr], direct: Vec<SocketAddr>) -> Vec<SocketAddr> {
    let mut addresses: Vec<SocketAddr> = relays
        .iter()
        .map(|ip| SocketAddr::new(IpAddr::V4(*ip), RELAY_PORT))
        .collect();
    addresses.extend(direct);
    addresses
}

/// The addresses to connect to for `host:port`, given the direct ones.
pub(crate) fn with_relays(
    host: &str,
    port: u16,
    direct: io::Result<Vec<SocketAddr>>,
) -> io::Result<Vec<SocketAddr>> {
    if port != HTTPS_PORT
        || host.parse::<IpAddr>().is_ok()
        || host.eq_ignore_ascii_case("localhost")
        || !is_failing(host)
    {
        return direct;
    }
    let relays = relays_of(host);
    if relays.is_empty() {
        return direct;
    }
    Ok(ordered(&relays, direct.unwrap_or_default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn direct() -> io::Result<Vec<SocketAddr>> {
        Ok(vec!["45.77.240.100:443".parse().unwrap()])
    }

    fn set_relays(host: &str, addresses: &[Ipv4Addr]) {
        relays()
            .lock()
            .unwrap()
            .insert(host.into(), (addresses.to_vec(), Instant::now() + RELAYS_FOR));
    }

    #[test]
    fn only_names_on_the_https_port_have_relays() {
        assert_eq!(relayed_host("https://Api.Example.dev/a?b=1").as_deref(), Some("api.example.dev"));
        assert_eq!(relayed_host("https://api.example.dev:443/"), relayed_host("https://api.example.dev/"));
        assert_eq!(relayed_host("https://api.example.dev:10443/"), None);
        assert_eq!(relayed_host("http://api.example.dev/"), None);
        assert_eq!(relayed_host("https://1.1.1.1/dns-query"), None);
        assert_eq!(relayed_host("https://localhost/"), None);
        assert_eq!(relayed_host("not a url"), None);
    }

    #[test]
    fn a_host_that_connects_keeps_its_direct_addresses() {
        set_relays("healthy.example.dev", &[Ipv4Addr::new(185, 70, 196, 213)]);
        let addresses = with_relays("healthy.example.dev", 443, direct()).unwrap();
        assert_eq!(addresses, direct().unwrap());
    }

    #[test]
    fn after_a_failed_connection_the_relays_come_first() {
        let relay = Ipv4Addr::new(185, 70, 196, 213);
        set_relays("failing.example.dev", &[relay]);
        connection_failed("https://failing.example.dev/skins/assets/manifest");
        let addresses = with_relays("failing.example.dev", 443, direct()).unwrap();
        assert_eq!(
            addresses,
            vec![SocketAddr::new(IpAddr::V4(relay), RELAY_PORT), "45.77.240.100:443".parse().unwrap()]
        );
        // Another port of the same host is another service.
        assert_eq!(with_relays("failing.example.dev", 10443, direct()).unwrap(), direct().unwrap());
    }

    #[test]
    fn relays_stand_in_for_a_name_that_no_longer_resolves() {
        let relay = Ipv4Addr::new(185, 70, 196, 213);
        set_relays("unresolved.example.dev", &[relay]);
        connection_failed("https://unresolved.example.dev/");
        let missing = Err(io::Error::new(io::ErrorKind::NotFound, "no usable address"));
        let addresses = with_relays("unresolved.example.dev", 443, missing).unwrap();
        assert_eq!(addresses, vec![SocketAddr::new(IpAddr::V4(relay), RELAY_PORT)]);
    }

    #[test]
    fn a_host_without_relays_is_left_alone() {
        set_relays("alone.example.dev", &[]);
        connection_failed("https://alone.example.dev/");
        assert_eq!(with_relays("alone.example.dev", 443, direct()).unwrap(), direct().unwrap());
        let missing = with_relays(
            "alone.example.dev",
            443,
            Err(io::Error::new(io::ErrorKind::NotFound, "no usable address")),
        );
        assert!(missing.is_err());
    }

    #[test]
    fn a_host_that_recovered_goes_direct_again() {
        set_relays("back.example.dev", &[Ipv4Addr::new(185, 70, 196, 213)]);
        connection_failed("https://back.example.dev/");
        assert!(on_relays("https://back.example.dev/health"));
        recovered("https://back.example.dev/health");
        assert!(!on_relays("https://back.example.dev/health"));
        assert_eq!(with_relays("back.example.dev", 443, direct()).unwrap(), direct().unwrap());
        // Without relays there is nothing to be on.
        set_relays("bare.example.dev", &[]);
        connection_failed("https://bare.example.dev/");
        assert!(!on_relays("https://bare.example.dev/health"));
    }

    #[test]
    fn the_failure_is_forgotten_after_a_while() {
        set_relays("recovered.example.dev", &[Ipv4Addr::new(185, 70, 196, 213)]);
        failing()
            .lock()
            .unwrap()
            .insert("recovered.example.dev".into(), Instant::now() - Duration::from_secs(1));
        assert_eq!(with_relays("recovered.example.dev", 443, direct()).unwrap(), direct().unwrap());
    }
}

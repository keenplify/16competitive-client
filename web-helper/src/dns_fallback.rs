//! Name lookup that survives a broken system resolver.
//!
//! Browsers such as Brave and Chrome may use secure DNS (DNS over HTTPS), so the
//! web page can reach the service while the helper, which asks Windows, cannot:
//! the ISP's resolver fails or a DNS filter returns a blocked or empty answer.
//! When the system lookup gives no usable address, the helper asks public DoH
//! resolvers by IP address, which needs no lookup of its own. Only the host name
//! is sent to them. The TLS certificate is still checked against the host name,
//! so a wrong answer cannot impersonate the service.

use std::collections::HashMap;
use std::io;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Public resolvers addressed by IP, with their JSON query paths.
const RESOLVERS: [&str; 2] = ["https://1.1.1.1/dns-query", "https://8.8.8.8/resolve"];
const QUERY_TIMEOUT: Duration = Duration::from_secs(4);
const MIN_CACHE: Duration = Duration::from_secs(60);
const MAX_CACHE: Duration = Duration::from_secs(600);
const MAX_ANSWER_BYTES: u64 = 16 * 1024;

/// ureq resolver: the system lookup first, DoH when it yields nothing usable. A host
/// whose connections fail gets its relays in front (see `api_relay`).
pub(crate) fn resolve(netloc: &str) -> io::Result<Vec<SocketAddr>> {
    let direct = resolve_direct(netloc);
    match split_netloc(netloc) {
        Some((host, port)) => crate::api_relay::with_relays(&host, port, direct),
        None => direct,
    }
}

/// Without the relays: also used to find out whether the direct route works again.
pub(crate) fn resolve_direct(netloc: &str) -> io::Result<Vec<SocketAddr>> {
    let system = netloc
        .to_socket_addrs()
        .map(|addresses| addresses.collect::<Vec<_>>());
    if let Ok(addresses) = &system {
        if usable(addresses) {
            return system;
        }
    }
    let Some((host, port)) = split_netloc(netloc) else {
        return system;
    };
    if host.parse::<IpAddr>().is_ok() || host.eq_ignore_ascii_case("localhost") {
        return system;
    }
    let started = Instant::now();
    let answer = fallback(&host);
    // Cache hits were logged when first answered.
    if answer.as_ref().is_none_or(|(_, source)| *source != "cache") {
        crate::network_log::record(
            "dns_fallback",
            serde_json::json!({
                "host": host,
                "system": match &system {
                    Err(_) => "error",
                    Ok(addresses) if addresses.is_empty() => "empty",
                    Ok(_) => "filtered",
                },
                "systemOsError": system.as_ref().err().and_then(io::Error::raw_os_error),
                "resolver": answer.as_ref().map(|(_, source)| *source),
                "addresses": answer.as_ref().map_or(0, |(addresses, _)| addresses.len()),
                "elapsedMs": started.elapsed().as_millis() as u64,
            }),
        );
    }
    match answer.map(|(addresses, _)| addresses) {
        Some(addresses) => Ok(addresses
            .into_iter()
            .map(|ip| SocketAddr::new(IpAddr::V4(ip), port))
            .collect()),
        None => match system {
            Err(error) => Err(error),
            Ok(_) => Err(io::Error::new(io::ErrorKind::NotFound, "no usable address")),
        },
    }
}

/// A DNS filter answers a blocked name with 0.0.0.0 or a loopback address. An
/// answer made only of those cannot be the service.
fn usable(addresses: &[SocketAddr]) -> bool {
    addresses.iter().any(|address| {
        let ip = address.ip();
        !ip.is_unspecified() && !ip.is_loopback()
    })
}

fn split_netloc(netloc: &str) -> Option<(String, u16)> {
    let (host, port) = netloc.rsplit_once(':')?;
    let port = port.parse().ok()?;
    let host = host.trim_start_matches('[').trim_end_matches(']');
    (!host.is_empty()).then(|| (host.to_ascii_lowercase(), port))
}

/// Host name to its DoH addresses and when they expire.
type Cache = HashMap<String, (Vec<Ipv4Addr>, Instant)>;

fn cache() -> &'static Mutex<Cache> {
    static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();
    CACHE.get_or_init(Default::default)
}

/// The addresses and where they came from: "cache" or the resolver's URL.
pub(crate) fn fallback(host: &str) -> Option<(Vec<Ipv4Addr>, &'static str)> {
    if let Some((addresses, expires)) = cache().lock().ok()?.get(host) {
        if *expires > Instant::now() {
            return Some((addresses.clone(), "cache"));
        }
    }
    for resolver in RESOLVERS {
        if let Some((addresses, ttl)) = query(resolver, host) {
            if let Ok(mut cache) = cache().lock() {
                cache.insert(host.to_owned(), (addresses.clone(), Instant::now() + ttl));
            }
            return Some((addresses, resolver));
        }
    }
    None
}

fn query(resolver: &str, host: &str) -> Option<(Vec<Ipv4Addr>, Duration)> {
    // A plain agent: the resolvers are IP addresses, so this never recurses.
    let agent = ureq::AgentBuilder::new()
        .tls_config(crate::tls::config())
        .redirects(0)
        .timeout(QUERY_TIMEOUT)
        .build();
    let response = agent
        .get(resolver)
        .query("name", host)
        .query("type", "A")
        .set("Accept", "application/dns-json")
        .call()
        .ok()?;
    let mut body = String::new();
    io::Read::read_to_string(
        &mut io::Read::take(response.into_reader(), MAX_ANSWER_BYTES),
        &mut body,
    )
    .ok()?;
    parse_answer(&body)
}

/// Reads the JSON answer shared by Cloudflare and Google. CNAME records are
/// skipped; only public IPv4 addresses are kept.
fn parse_answer(body: &str) -> Option<(Vec<Ipv4Addr>, Duration)> {
    let value: serde_json::Value = serde_json::from_str(body).ok()?;
    if value.get("Status")?.as_u64()? != 0 {
        return None;
    }
    let mut addresses = Vec::new();
    let mut ttl = MAX_CACHE;
    for record in value.get("Answer")?.as_array()? {
        if record.get("type").and_then(|kind| kind.as_u64()) != Some(1) {
            continue;
        }
        let Some(ip) = record
            .get("data")
            .and_then(|data| data.as_str())
            .and_then(|data| data.parse::<Ipv4Addr>().ok())
        else {
            continue;
        };
        if ip.is_unspecified()
            || ip.is_loopback()
            || ip.is_private()
            || ip.is_link_local()
            || ip.is_broadcast()
        {
            continue;
        }
        if let Some(seconds) = record.get("TTL").and_then(|ttl| ttl.as_u64()) {
            ttl = ttl.min(Duration::from_secs(seconds));
        }
        if !addresses.contains(&ip) {
            addresses.push(ip);
        }
    }
    (!addresses.is_empty()).then(|| (addresses, ttl.clamp(MIN_CACHE, MAX_CACHE)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_filtered_system_answer_is_not_usable() {
        let blocked: Vec<SocketAddr> = vec![
            "0.0.0.0:443".parse().unwrap(),
            "127.0.0.1:443".parse().unwrap(),
        ];
        assert!(!usable(&blocked));
        assert!(!usable(&[]));
        assert!(usable(&["45.77.240.100:10443".parse().unwrap()]));
    }

    #[test]
    fn netloc_is_split_into_host_and_port() {
        assert_eq!(
            split_netloc("Example.dev:10443"),
            Some(("example.dev".into(), 10443))
        );
        assert_eq!(split_netloc("[::1]:443"), Some(("::1".into(), 443)));
        assert_eq!(split_netloc("example.dev"), None);
        assert_eq!(split_netloc(":443"), None);
    }

    #[test]
    fn answers_keep_public_addresses_and_skip_cnames() {
        let body = r#"{"Status":0,"Answer":[
            {"name":"a.example","type":5,"TTL":300,"data":"b.example."},
            {"name":"b.example","type":1,"TTL":120,"data":"45.77.240.100"},
            {"name":"b.example","type":1,"TTL":120,"data":"45.77.240.100"},
            {"name":"b.example","type":1,"TTL":120,"data":"10.0.0.1"},
            {"name":"b.example","type":1,"TTL":120,"data":"0.0.0.0"}]}"#;
        let (addresses, ttl) = parse_answer(body).unwrap();
        assert_eq!(addresses, vec![Ipv4Addr::new(45, 77, 240, 100)]);
        assert_eq!(ttl, Duration::from_secs(120));
    }

    #[test]
    fn failed_or_empty_answers_are_rejected() {
        assert!(parse_answer(r#"{"Status":3,"Answer":[{"type":1,"data":"1.2.3.4"}]}"#).is_none());
        assert!(parse_answer(r#"{"Status":0}"#).is_none());
        assert!(parse_answer(r#"{"Status":0,"Answer":[{"type":1,"data":"127.0.0.1"}]}"#).is_none());
        assert!(parse_answer("not json").is_none());
    }

    #[test]
    fn ttl_is_clamped() {
        let (_, short) =
            parse_answer(r#"{"Status":0,"Answer":[{"type":1,"TTL":1,"data":"1.2.3.4"}]}"#).unwrap();
        assert_eq!(short, MIN_CACHE);
        let (_, long) =
            parse_answer(r#"{"Status":0,"Answer":[{"type":1,"TTL":86400,"data":"1.2.3.4"}]}"#)
                .unwrap();
        assert_eq!(long, MAX_CACHE);
    }

    /// Reaches the public resolvers; run with `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn public_resolvers_answer_by_ip() {
        for resolver in RESOLVERS {
            let (addresses, _) = query(resolver, "16competitive.papamo.dev")
                .unwrap_or_else(|| panic!("{resolver} answered"));
            assert!(!addresses.is_empty());
        }
        let addresses = resolve("16competitive.papamo.dev:10443").unwrap();
        assert!(addresses.iter().all(|address| address.port() == 10443));
    }
}

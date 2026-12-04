use base64::{engine::general_purpose::STANDARD_NO_PAD, Engine};
use competitive16_web_helper::Connection;
use ssh2::{HashType, MethodType, Session};
use std::net::{Ipv4Addr, SocketAddrV4, TcpStream};
use std::time::Duration;

pub(super) const WORKER: Ipv4Addr = Ipv4Addr::new(192, 168, 1, 102);
// SHA-256 fingerprint of the PH worker's RSA host key, obtained over pinned SSH.
const FINGERPRINT: &str = "8QsPnYkBGxeylojyoa/WnlyW4dK1yoShYOe0JohOoqA";

pub(super) fn select_route(connection: &mut Connection) {
    if uses_worker(&connection.host, connection.port) && verified_worker() == Some(true) {
        connection.host = WORKER.to_string();
    }
}

fn uses_worker(host: &str, port: u16) -> bool {
    host.eq_ignore_ascii_case("csph.ddns.net") && matches!(port, 27041..=27045 | 27050)
}

fn verified_worker() -> Option<bool> {
    let address = SocketAddrV4::new(WORKER, 2222);
    // A VM can reach the physical LAN through NAT while having a different subnet.
    let socket = TcpStream::connect_timeout(&address.into(), Duration::from_millis(400)).ok()?;
    let mut session = Session::new().ok()?;
    session.set_timeout(800);
    session
        .method_pref(MethodType::HostKey, "rsa-sha2-512,rsa-sha2-256")
        .ok()?;
    session.set_tcp_stream(socket);
    // Key exchange verifies possession of the host private key before any login.
    session.handshake().ok()?;
    Some(STANDARD_NO_PAD.encode(session.host_key_hash(HashType::Sha256)?) == FINGERPRINT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_managed_philippines_slots_are_candidates() {
        for port in [27041, 27042, 27043, 27044, 27045, 27050] {
            assert!(uses_worker("CSPH.ddns.net", port));
        }
        assert!(!uses_worker("csph.ddns.net", 27046));
        assert!(!uses_worker("csph.ddns.net.example", 27041));
    }

    #[test]
    #[ignore = "requires direct reachability to the Philippines worker LAN"]
    fn verifies_the_live_worker_on_its_private_address() {
        assert_eq!(verified_worker(), Some(true));
    }
}

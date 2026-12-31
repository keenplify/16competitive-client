//! One HTTPS trust policy for every request the helper makes.
//!
//! The bundled Mozilla roots alone reject a connection that security software on
//! the PC has re-signed (antivirus "web scanning", a school or café proxy). The
//! browser accepts those because it trusts the system store, so the web page
//! worked while the helper could not reach the service at all. Trusting the
//! system store as well gives the helper the same reach as the browser. The
//! bundled roots stay, because Windows fills its own store lazily and may not
//! yet hold a root the service needs.

use std::sync::{Arc, OnceLock};

fn roots() -> rustls::RootCertStore {
    let mut roots = rustls::RootCertStore {
        roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
    };
    // A store that cannot be read, or an entry that cannot be parsed, is skipped:
    // the bundled roots still apply.
    roots.add_parsable_certificates(rustls_native_certs::load_native_certs().certs);
    roots
}

pub(crate) fn config() -> Arc<rustls::ClientConfig> {
    static CONFIG: OnceLock<Arc<rustls::ClientConfig>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let config = rustls::ClientConfig::builder_with_provider(
                rustls::crypto::ring::default_provider().into(),
            )
            .with_protocol_versions(&[&rustls::version::TLS12, &rustls::version::TLS13])
            .expect("ring supports TLS 1.2 and 1.3")
            .with_root_certificates(roots())
            .with_no_client_auth();
            Arc::new(config)
        })
        .clone()
}

/// Use this wherever the helper would call `ureq::AgentBuilder::new()`. It also
/// falls back to DNS over HTTPS when the system cannot look a name up, and
/// records failed requests in the helper network log.
pub(crate) fn agent_builder() -> ureq::AgentBuilder {
    ureq::AgentBuilder::new()
        .tls_config(config())
        .resolver(crate::dns_fallback::resolve)
        .middleware(crate::network_log::middleware)
}

/// One agent for ordinary reads of the API, so they share its open connections.
///
/// A router that shares several internet lines can send each new connection down
/// another line, and one of them may not reach the service: a helper that opens a
/// connection for every request then fails again and again while a browser, which
/// keeps its connection, works. Reusing a connection that got through avoids that.
/// Only for `GET`: the HTTP client repeats a read on a new connection when a kept
/// one has gone stale, but it does not repeat a `POST`.
pub(crate) fn api_agent() -> ureq::Agent {
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    AGENT
        .get_or_init(|| {
            agent_builder()
                .redirects(0)
                .timeout_connect(crate::CONNECT_TIMEOUT)
                .timeout(std::time::Duration::from_secs(10))
                .build()
        })
        .clone()
}

/// The same trust for the voice chat WebSocket.
pub(crate) fn connector() -> tokio_tungstenite::Connector {
    tokio_tungstenite::Connector::Rustls(config())
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_of_the_api_share_one_connection() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            // One connection only: a second request on a new one would never be answered.
            let (mut stream, _) = listener.accept().unwrap();
            let mut served = 0;
            let mut buffer = [0; 2048];
            while served < 2 {
                let read = stream.read(&mut buffer).unwrap();
                assert!(read > 0);
                stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok").unwrap();
                served += 1;
            }
        });
        for _ in 0..2 {
            let answer = super::api_agent().get(&format!("http://{address}/health")).call().unwrap();
            assert_eq!(answer.into_string().unwrap(), "ok");
        }
        server.join().unwrap();
    }

    #[test]
    fn the_system_store_only_adds_to_the_bundled_roots() {
        let bundled = webpki_roots::TLS_SERVER_ROOTS.len();
        assert!(super::roots().len() >= bundled);
        // Windows always ships roots of its own.
        #[cfg(windows)]
        assert!(super::roots().len() > bundled);
        let _ = super::agent_builder().build();
        assert!(matches!(super::connector(), tokio_tungstenite::Connector::Rustls(_)));
    }
}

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

/// The same trust for the voice chat WebSocket.
pub(crate) fn connector() -> tokio_tungstenite::Connector {
    tokio_tungstenite::Connector::Rustls(config())
}

#[cfg(test)]
mod tests {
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

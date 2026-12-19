//! Tells apart why the helper could not reach the service, so a player can fix
//! the right thing: a failed name lookup (DNS), a connection that the PC refused
//! (firewall), a secure connection that something re-signed or cut (antivirus or a
//! network filter), or no answer at all.

use std::error::Error as _;
use std::io;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Cause {
    Dns,
    Blocked,
    Intercepted,
    Timeout,
    Other,
}

impl Cause {
    pub(crate) fn of(transport: &ureq::Transport) -> Cause {
        match transport.kind() {
            ureq::ErrorKind::Dns => Cause::Dns,
            ureq::ErrorKind::ConnectionFailed => match tls_error(transport) {
                Some(_) => Cause::Intercepted,
                None if handshake(transport) => Cause::Intercepted,
                None => match io_kind(transport) {
                    Some(io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock) => Cause::Timeout,
                    _ => Cause::Blocked,
                },
            },
            ureq::ErrorKind::Io => match io_kind(transport) {
                Some(io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock) => Cause::Timeout,
                _ => Cause::Other,
            },
            _ => Cause::Other,
        }
    }

    pub(crate) fn code(self) -> &'static str {
        match self {
            Cause::Dns => "NET_DNS",
            Cause::Blocked => "NET_BLOCKED",
            Cause::Intercepted => "NET_TLS",
            Cause::Timeout => "NET_TIMEOUT",
            Cause::Other => "NET_OTHER",
        }
    }

    /// The player-facing text. `helper` is the helper's branded name.
    pub(crate) fn message(self, helper: &str) -> String {
        let text = match self {
            Cause::Dns => "Your PC could not look up the game service address (DNS). Restart your router, or set your network's DNS to 1.1.1.1 or 8.8.8.8, then press Launch again on the web page.".to_owned(),
            Cause::Blocked => format!("Your firewall or antivirus blocked {helper} from connecting to the game service. Allow {helper} in it, then press Launch again on the web page."),
            Cause::Intercepted => format!("Your antivirus or a network filter interrupted {helper}'s secure connection. Turn off its web or HTTPS scanning for {helper}, or add {helper} as an exception, then press Launch again on the web page."),
            Cause::Timeout => format!("The game service did not answer in time. If the web page works, a firewall or antivirus may be holding {helper}'s connection: allow {helper} in it, then press Launch again on the web page."),
            Cause::Other => "Could not reach the game service. Check your internet connection, then press Launch again on the web page.".to_owned(),
        };
        format!("{text} ({})", self.code())
    }
}

/// True when the request certainly never reached the server, so a single-use
/// link can be sent again without spending it twice.
pub(crate) fn nothing_sent(transport: &ureq::Transport) -> bool {
    matches!(
        transport.kind(),
        ureq::ErrorKind::Dns | ureq::ErrorKind::ConnectionFailed
    )
}

fn io_error(transport: &ureq::Transport) -> Option<&io::Error> {
    transport.source()?.downcast_ref::<io::Error>()
}

fn io_kind(transport: &ureq::Transport) -> Option<io::ErrorKind> {
    io_error(transport).map(io::Error::kind)
}

fn tls_error(transport: &ureq::Transport) -> Option<&rustls::Error> {
    io_error(transport)?
        .get_ref()?
        .downcast_ref::<rustls::Error>()
}

/// ureq names a failed TLS handshake this way; a reset during it is a filter
/// cutting the connection rather than the TCP connect being refused.
fn handshake(transport: &ureq::Transport) -> bool {
    transport
        .message()
        .is_some_and(|message| message.contains("tls"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::time::Duration;

    fn transport(error: ureq::Error) -> ureq::Transport {
        match error {
            ureq::Error::Transport(transport) => transport,
            ureq::Error::Status(status, _) => panic!("unexpected status {status}"),
        }
    }

    fn agent() -> ureq::Agent {
        ureq::AgentBuilder::new()
            .tls_config(crate::tls::config())
            .timeout(Duration::from_secs(3))
            .build()
    }

    #[test]
    fn a_refused_connection_is_blocked_and_was_never_sent() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let failure = transport(
            agent()
                .get(&format!("https://127.0.0.1:{port}/"))
                .call()
                .unwrap_err(),
        );
        assert_eq!(Cause::of(&failure), Cause::Blocked);
        assert!(nothing_sent(&failure));
    }

    #[test]
    fn a_cut_handshake_is_intercepted() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            drop(stream);
        });
        let failure = transport(
            agent()
                .get(&format!("https://127.0.0.1:{port}/"))
                .call()
                .unwrap_err(),
        );
        server.join().unwrap();
        assert_eq!(Cause::of(&failure), Cause::Intercepted);
        assert!(nothing_sent(&failure));
    }

    #[test]
    fn a_certificate_from_an_unknown_issuer_is_intercepted() {
        // Plain text where a certificate should be makes rustls reject the peer.
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            use std::io::Write;
            let (mut stream, _) = listener.accept().unwrap();
            let _ = stream.write_all(b"HTTP/1.1 200 OK\r\n\r\n");
            std::thread::sleep(Duration::from_millis(200));
        });
        let failure = transport(
            agent()
                .get(&format!("https://127.0.0.1:{port}/"))
                .call()
                .unwrap_err(),
        );
        server.join().unwrap();
        assert_eq!(Cause::of(&failure), Cause::Intercepted);
    }

    #[test]
    fn an_unknown_name_is_dns() {
        let failure = transport(
            agent()
                .get("https://name-that-does-not-exist.invalid/")
                .call()
                .unwrap_err(),
        );
        assert_eq!(Cause::of(&failure), Cause::Dns);
        assert!(nothing_sent(&failure));
    }

    #[test]
    fn every_message_names_the_helper_and_its_code() {
        for cause in [
            Cause::Dns,
            Cause::Blocked,
            Cause::Intercepted,
            Cause::Timeout,
            Cause::Other,
        ] {
            let message = cause.message("Test Helper");
            assert!(message.ends_with(&format!("({})", cause.code())));
            assert!(message.contains("press Launch again"));
            if matches!(cause, Cause::Blocked | Cause::Intercepted | Cause::Timeout) {
                assert!(message.contains("Test Helper"));
            }
        }
    }
}

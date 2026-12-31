//! A small local record of the helper's network trouble, so an issue report can
//! say why the helper could not reach the service.
//!
//! A failed Launch shows a popup and the helper exits, and the web page cannot
//! fetch helper diagnostics while the helper is unreachable. So each failure is
//! written to a bounded file in the helper's data folder. The next report sent
//! while the helper is connected includes the recent lines.
//!
//! Only fixed fields go in: host, a path with long or secret-looking segments
//! replaced, the failure cause and OS error codes. No query strings, bodies,
//! tokens, player names or the PC's own addresses.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};

const FILE_NAME: &str = "helper-network.log";
/// The file is cut back to KEEP_BYTES once it passes MAX_BYTES.
const MAX_BYTES: u64 = 64 * 1024;
const KEEP_BYTES: usize = 32 * 1024;
/// What a report includes.
const REPORT_BYTES: usize = 24 * 1024;
const MAX_LINE: usize = 1024;

/// Appends one event. Logging never fails the caller.
pub(crate) fn record(event: &str, fields: Value) {
    // Tests write to their own folders, never this PC's real log.
    if cfg!(test) {
        return;
    }
    if let Ok(dir) = crate::user_config_dir() {
        let _ = record_in(&dir, event, fields);
    }
}

/// The section appended to helper diagnostics.
pub(crate) fn recent() -> String {
    let lines = crate::user_config_dir()
        .ok()
        .and_then(|dir| recent_in(&dir))
        .unwrap_or_default();
    let header = format!(
        "[Helper network log] helper {} on {}",
        crate::helper_fingerprint().get(..10).unwrap_or("unknown"),
        std::env::consts::OS
    );
    if lines.is_empty() {
        format!("{header}\nNo network problems recorded.")
    } else {
        format!("{header}\n{lines}")
    }
}

/// ureq middleware for every helper agent: records requests that fail without
/// an answer, and server errors. Normal answers, including 4xx, are not logged.
// The signature is ureq's middleware contract.
#[allow(clippy::result_large_err)]
pub(crate) fn middleware(
    request: ureq::Request,
    next: ureq::MiddlewareNext,
) -> Result<ureq::Response, ureq::Error> {
    let target = target(request.url());
    let url = request.url().to_owned();
    let method = request.method().to_owned();
    crate::api_ping::used(&url);
    let started = Instant::now();
    let result = next.handle(request);
    let elapsed = started.elapsed().as_millis() as u64;
    match &result {
        Err(ureq::Error::Transport(transport)) => {
            // Nothing reached the server: its relays, if it has any, go first for a while.
            if matches!(transport.kind(), ureq::ErrorKind::ConnectionFailed | ureq::ErrorKind::Dns) {
                crate::api_relay::connection_failed(&url);
            }
            let mut fields = transport_fields(transport);
            merge(&mut fields, json!({"method": method, "elapsedMs": elapsed}));
            merge(&mut fields, target);
            record("request_failed", fields);
        }
        Err(ureq::Error::Status(status, _)) if *status == 429 || *status >= 500 => {
            let mut fields = json!({"method": method, "status": status, "elapsedMs": elapsed});
            merge(&mut fields, target);
            record("server_error", fields);
        }
        _ => {}
    }
    result
}

/// Why a request failed, in fixed fields only.
pub(crate) fn transport_fields(transport: &ureq::Transport) -> Value {
    use std::error::Error as _;
    let cause = crate::network_failure::Cause::of(transport);
    let mut fields = json!({
        "cause": cause.code(),
        "kind": format!("{:?}", transport.kind()),
        "stage": transport.message().map(|message| clip(message, 60)),
    });
    if let Some(io) = transport
        .source()
        .and_then(|source| source.downcast_ref::<io::Error>())
    {
        fields["ioKind"] = json!(format!("{:?}", io.kind()));
        fields["osError"] = json!(io.raw_os_error());
        if let Some(tls) = io
            .get_ref()
            .and_then(|inner| inner.downcast_ref::<rustls::Error>())
        {
            fields["tls"] = json!(clip(&format!("{tls:?}"), 120));
        }
    }
    fields
}

fn merge(into: &mut Value, from: Value) {
    if let (Value::Object(into), Value::Object(from)) = (into, from) {
        into.extend(from);
    }
}

fn clip(text: &str, limit: usize) -> String {
    text.chars().take(limit).collect()
}

/// Host, port and a path safe to keep: the query is dropped, and any segment
/// that could carry a token is replaced. Match ids (UUIDs) stay.
fn target(url: &str) -> Value {
    let Ok(url) = url::Url::parse(url) else {
        return json!({"host": "invalid"});
    };
    let path = url
        .path_segments()
        .map(|segments| {
            segments
                .take(8)
                .map(|segment| {
                    let plain = segment.len() <= 32
                        && segment.bytes().all(|b| {
                            b.is_ascii_lowercase() || b.is_ascii_digit() || b"-_.".contains(&b)
                        });
                    if plain || uuid::Uuid::parse_str(segment).is_ok() {
                        segment
                    } else {
                        ":value"
                    }
                })
                .collect::<Vec<_>>()
                .join("/")
        })
        .unwrap_or_default();
    json!({
        "host": url.host_str().map(|host| clip(host, 80)),
        "port": url.port_or_known_default(),
        "path": format!("/{path}"),
    })
}

fn record_in(dir: &Path, event: &str, fields: Value) -> io::Result<()> {
    let mut line = Map::new();
    line.insert("at".into(), json!(iso_now()));
    line.insert("event".into(), json!(event));
    if let Value::Object(fields) = fields {
        line.extend(fields);
    }
    let mut text = Value::Object(line).to_string();
    if text.len() > MAX_LINE {
        text = json!({"at": iso_now(), "event": event, "truncated": true}).to_string();
    }
    text.push('\n');
    fs::create_dir_all(dir)?;
    let path = dir.join(FILE_NAME);
    refuse_links(&path)?;
    if fs::metadata(&path).is_ok_and(|meta| meta.len() > MAX_BYTES) {
        shrink(dir, &path)?;
    }
    OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)?
        .write_all(text.as_bytes())
}

/// The log is only ever a plain file of our own.
fn refuse_links(path: &Path) -> io::Result<()> {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return Ok(());
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err(io::Error::other("reparse point"));
        }
    }
    if meta.is_file() && !meta.file_type().is_symlink() {
        Ok(())
    } else {
        Err(io::Error::other("not a plain file"))
    }
}

fn shrink(dir: &Path, path: &Path) -> io::Result<()> {
    let bytes = fs::read(path)?;
    let tail = whole_lines(&bytes, KEEP_BYTES);
    let temp: PathBuf = dir.join(format!("helper-network-{}.tmp", uuid::Uuid::new_v4()));
    fs::write(&temp, tail)?;
    fs::rename(&temp, path).inspect_err(|_| {
        let _ = fs::remove_file(&temp);
    })
}

/// The last `limit` bytes, starting at a line boundary.
fn whole_lines(bytes: &[u8], limit: usize) -> &[u8] {
    if bytes.len() <= limit {
        return bytes;
    }
    let tail = &bytes[bytes.len() - limit..];
    match tail.iter().position(|&b| b == b'\n') {
        Some(newline) => &tail[newline + 1..],
        None => &[],
    }
}

fn recent_in(dir: &Path) -> Option<String> {
    let path = dir.join(FILE_NAME);
    refuse_links(&path).ok()?;
    let bytes = fs::read(&path).ok()?;
    Some(
        String::from_utf8_lossy(whole_lines(&bytes, REPORT_BYTES))
            .trim_end()
            .to_owned(),
    )
}

/// UTC time as `YYYY-MM-DDTHH:MM:SS.mmmZ`, to line up with server logs.
fn iso_now() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    iso(millis)
}

fn iso(millis: i64) -> String {
    let (days, ms) = (millis.div_euclid(86_400_000), millis.rem_euclid(86_400_000));
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        ms / 3_600_000,
        ms / 60_000 % 60,
        ms / 1_000 % 60,
        ms % 1_000
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        std::env::temp_dir().join(format!("16c-network-log-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn iso_times_match_known_dates() {
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_797_671_992_410), "2026-12-19T09:19:52.410Z");
        assert_eq!(iso(951_782_400_000), "2000-02-29T00:00:00.000Z");
    }

    #[test]
    fn targets_drop_queries_and_secret_looking_segments() {
        let value = target("https://16competitive.papamo.dev:10443/matches/60cde1d1-c6fa-4536-9f9c-d367afc9c60a/assets/file?path=secret");
        assert_eq!(value["host"], "16competitive.papamo.dev");
        assert_eq!(value["port"], 10443);
        assert_eq!(
            value["path"],
            "/matches/60cde1d1-c6fa-4536-9f9c-d367afc9c60a/assets/file"
        );
        let value = target("https://example.dev/auth/AbCdEf0123456789secretTokenValue123/consume");
        assert_eq!(value["path"], "/auth/:value/consume");
        assert!(!value.to_string().contains("secret"));
        assert_eq!(target("not a url")["host"], "invalid");
    }

    #[test]
    fn events_are_appended_and_read_back() {
        let dir = temp_dir();
        assert_eq!(recent_in(&dir), None);
        record_in(
            &dir,
            "request_failed",
            json!({"cause": "NET_DNS", "host": "example.dev"}),
        )
        .unwrap();
        record_in(&dir, "handoff", json!({"outcome": "ok"})).unwrap();
        let lines = recent_in(&dir).unwrap();
        let parsed: Vec<Value> = lines
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0]["event"], "request_failed");
        assert_eq!(parsed[0]["cause"], "NET_DNS");
        assert!(parsed[1]["at"].as_str().unwrap().ends_with('Z'));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_file_stays_bounded_and_keeps_whole_lines() {
        let dir = temp_dir();
        for index in 0..2_000 {
            record_in(
                &dir,
                "request_failed",
                json!({"index": index, "padding": "x".repeat(40)}),
            )
            .unwrap();
        }
        let size = fs::metadata(dir.join(FILE_NAME)).unwrap().len();
        assert!(size <= MAX_BYTES + MAX_LINE as u64, "{size}");
        let lines = recent_in(&dir).unwrap();
        assert!(lines.len() <= REPORT_BYTES);
        for line in lines.lines() {
            serde_json::from_str::<Value>(line).unwrap();
        }
        assert!(lines.contains("\"index\":1999"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn oversized_events_are_cut_to_a_marker() {
        let dir = temp_dir();
        record_in(&dir, "request_failed", json!({"stage": "y".repeat(4_000)})).unwrap();
        let line = recent_in(&dir).unwrap();
        assert!(line.contains("\"truncated\":true"));
        assert!(!line.contains("yyyy"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn failed_requests_are_logged_with_their_cause() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let agent = ureq::AgentBuilder::new()
            .tls_config(crate::tls::config())
            .timeout(std::time::Duration::from_secs(3))
            .build();
        let Err(ureq::Error::Transport(transport)) =
            agent.get(&format!("https://127.0.0.1:{port}/x")).call()
        else {
            panic!("expected a transport failure");
        };
        let fields = transport_fields(&transport);
        assert_eq!(fields["cause"], "NET_BLOCKED");
        assert_eq!(fields["kind"], "ConnectionFailed");
        assert_eq!(fields["ioKind"], "ConnectionRefused");
        assert!(fields["osError"].is_number());
    }
}

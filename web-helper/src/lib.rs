use serde::Deserialize;
use url::Url;

pub const SCHEME: &str = "competitive16-helper";

#[derive(Debug, PartialEq, Eq)]
pub struct LaunchLink {
    pub api_origin: String,
    pub match_id: String,
    pub handoff: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct CheckLink {
    pub api_origin: String,
    pub handoff: String,
    pub local_settings: Option<LocalSettings>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct LocalSettings { pub port: u16, pub token: String, pub origin: String }

pub fn allowed_api_origin(value: &str, development: bool) -> Option<String> {
    let url = Url::parse(value).ok()?;
    if !url.username().is_empty() || url.password().is_some() || url.path() != "/" ||
        url.query().is_some() || url.fragment().is_some() { return None; }
    let host = url.host_str()?;
    let origin = url.origin().ascii_serialization();
    let ph_origins = serde_json::from_str::<Vec<&str>>(include_str!("../../src/shared/ph-api-origins.json")).ok()?;
    if url.scheme() == "https" && ph_origins.contains(&origin.as_str()) {
        return Some(origin);
    }
    if development && url.scheme() == "http" && (host == "127.0.0.1" || host == "localhost") {
        return Some(url.origin().ascii_serialization());
    }
    if url.scheme() != "https" || url.port().is_some() ||
        (host != "16competitive.papamo.dev" &&
         !(host.ends_with(".16competitive.papamo.dev") &&
           host[..host.len() - ".16competitive.papamo.dev".len()].chars()
               .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-'))) {
        return None;
    }
    Some(url.origin().ascii_serialization())
}

pub fn partner_for_web_origin(value: &str) -> Option<String> {
    let origins: std::collections::HashMap<String, String> = serde_json::from_str(
        include_str!("../../src/shared/partner-web-origins.json")
    ).ok()?;
    origins.get(value).cloned()
}

pub fn allowed_web_origin(value: &str, development: bool) -> Option<String> {
    allowed_api_origin(value, development).or_else(||
        partner_for_web_origin(value).map(|_| value.to_owned()))
}

pub fn parse_launch_link(value: &str, development: bool) -> Option<LaunchLink> {
    let url = Url::parse(value).ok()?;
    if url.scheme() != SCHEME || url.host_str()? != "join" ||
        !url.username().is_empty() || url.password().is_some() || url.port().is_some() ||
        url.fragment().is_some() { return None; }
    let match_id = url.path().strip_prefix('/')?;
    if match_id.len() != 36 || !match_id.bytes().enumerate().all(|(i, ch)|
        if [8, 13, 18, 23].contains(&i) { ch == b'-' } else { ch.is_ascii_hexdigit() }) { return None; }
    let mut api = None;
    let mut handoff = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "api" if api.is_none() => api = Some(value.into_owned()),
            "handoff" if handoff.is_none() => handoff = Some(value.into_owned()),
            _ => return None,
        }
    }
    let api_origin = allowed_api_origin(&api?, development)?;
    let handoff = handoff?;
    if !(32..=128).contains(&handoff.len()) ||
        !handoff.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-') { return None; }
    Some(LaunchLink { api_origin, match_id: match_id.to_owned(), handoff })
}

pub fn parse_check_link(value: &str, development: bool) -> Option<CheckLink> {
    let url = Url::parse(value).ok()?;
    if url.scheme() != SCHEME || url.host_str()? != "check-setup" ||
        url.path() != "" && url.path() != "/" ||
        !url.username().is_empty() || url.password().is_some() || url.port().is_some() ||
        url.fragment().is_some() { return None; }
    let mut api = None;
    let mut handoff = None;
    let mut port = None;
    let mut token = None;
    let mut origin = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "api" if api.is_none() => api = Some(value.into_owned()),
            "handoff" if handoff.is_none() => handoff = Some(value.into_owned()),
            "localPort" if port.is_none() => port = Some(value.into_owned()),
            "localToken" if token.is_none() => token = Some(value.into_owned()),
            "webOrigin" if origin.is_none() => origin = Some(value.into_owned()),
            _ => return None,
        }
    }
    let api_origin = allowed_api_origin(&api?, development)?;
    let handoff = handoff?;
    if !(32..=128).contains(&handoff.len()) ||
        !handoff.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-') { return None; }
    let local_settings = if port.is_some() || token.is_some() || origin.is_some() {
        let port = port?.parse::<u16>().ok()?;
        let token = token?;
        let origin = allowed_web_origin(&origin?, development)?;
        if port < 49152 || token.len()!=64 || !token.bytes().all(|b|b.is_ascii_hexdigit()) {return None;}
        Some(LocalSettings {port,token,origin})
    } else {None};
    Some(CheckLink { api_origin, handoff, local_settings })
}

#[derive(Debug, Deserialize)]
pub struct SessionResponse { pub token: String, #[serde(default)] pub player: Option<SessionPlayer> }
#[derive(Debug, Deserialize)]
pub struct SessionPlayer { pub id: String }

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    #[serde(default)]
    pub identity_match_id: Option<String>,
    pub match_id: String,
    pub mode: String,
    pub host: String,
    pub port: u16,
    pub password: String,
    pub join_token: String,
    pub player_name: String,
    /// CS 1.3 only: the folder name the match server advertises to WON clients.
    /// Absent from older servers; only the exact value "cstrike" is ever acted on.
    #[serde(default)]
    pub game_directory: Option<String>,
}

impl Connection {
    pub fn join_identity(&self) -> &str { self.identity_match_id.as_deref().unwrap_or(&self.match_id) }

    pub fn validate(&self, expected_match_id: &str) -> Result<(), &'static str> {
        if self.identity_match_id.as_ref().is_some_and(|id| uuid::Uuid::parse_str(id).is_err()) || self.match_id != expected_match_id || self.port == 0 ||
            !matches!(self.mode.as_str(), "cs13_3v3" | "cs13_1v1" | "5v5" | "3v3" | "2v2" | "unrated" | "legacy" | "legacy_3v3" | "ffa" | "arena") ||
            self.host.is_empty() || self.host.len() > 253 ||
            !self.host.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'.' || ch == b'-') ||
            self.password.len() > 128 ||
            !self.password.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-') ||
            !(32..=64).contains(&self.join_token.len()) ||
            !self.join_token.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-') {
            return Err("Invalid match connection from server");
        }
        if self.player_name.is_empty() || self.player_name.len() > 32 ||
            !self.player_name.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'_') {
            return Err("Invalid player name from server");
        }
        if (self.mode == "cs13_3v3" || self.mode == "cs13_1v1") &&
            (self.password.len() != 24 || !self.password.bytes().all(|ch| ch.is_ascii_hexdigit()) ||
             self.join_token.len() != 32) { return Err("Invalid CS 1.3 match connection"); }
        Ok(())
    }

    pub fn game(&self) -> &'static str { if (self.mode == "cs13_3v3" || self.mode == "cs13_1v1") { "cs13" } else { "cs16" } }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cs13_duel_uses_the_legacy_game_and_rejects_modern_credentials() {
        let mut connection = Connection { game_directory: None, identity_match_id: None, match_id: "duel".into(), mode: "cs13_1v1".into(), host: "127.0.0.1".into(), port: 27015, password: "a".repeat(24), join_token: "b".repeat(32), player_name: "DuelPlayer".into() };
        assert_eq!(connection.game(), "cs13");
        assert!(connection.validate("duel").is_ok());
        connection.password = "short".into();
        assert!(connection.validate("duel").is_err());
    }

    #[test]
    fn philippines_setup_and_join_require_the_exact_api_origin() {
        let token = "a".repeat(43);
        for origin in ["https://16competitive.papamo.dev:10443", "https://ph.16competitive.papamo.dev", "https://16competitive.olaguergeyming.com", "https://16competitive.olaguergeyming.com:2280"] {
            let setup = format!("competitive16-helper://check-setup?api={origin}&handoff={token}&localPort=55001&localToken={}&webOrigin={origin}", "b".repeat(64));
            assert_eq!(parse_check_link(&setup, false).unwrap().local_settings.unwrap().origin, origin);
            let join = format!("competitive16-helper://join/12345678-1234-4234-8234-123456789abc?api={origin}&handoff={token}");
            assert_eq!(parse_launch_link(&join, false).unwrap().api_origin, origin);
        }
        for bad in ["https://16competitive.papamo.dev:10444", "http://ph.16competitive.papamo.dev", "https://ph.16competitive.papamo.dev:8443", "http://16competitive.papamo.dev:10443", "http://16competitive.olaguergeyming.com:2280", "https://16competitive.olaguergeyming.com:2281", "https://16competitive.olaguergeyming.com.evil.test:2280"] {
            assert!(allowed_api_origin(bad, false).is_none());
        }
    }

    #[test]
    fn accepts_one_time_link() {
        let link = format!("competitive16-helper://join/12345678-1234-4234-8234-123456789abc?api=https%3A%2F%2Feuw.16competitive.papamo.dev&handoff={}", "a".repeat(43));
        assert_eq!(allowed_api_origin("https://euw.16competitive.papamo.dev", false).as_deref(), Some("https://euw.16competitive.papamo.dev"));
        assert_eq!(parse_launch_link(&link, false).unwrap().api_origin, "https://euw.16competitive.papamo.dev");
    }

    #[test]
    fn partner_browser_origin_never_becomes_an_api_origin() {
        let origin="https://counterstrike.olaguergeyming.com";
        assert_eq!(allowed_web_origin(origin,false).as_deref(),Some(origin));
        assert!(allowed_api_origin(origin,false).is_none());
        let link=format!("competitive16-helper://check-setup?api=https%3A%2F%2F16competitive.papamo.dev&handoff={}&localPort=55001&localToken={}&webOrigin={}","a".repeat(43),"b".repeat(64),origin);
        assert_eq!(parse_check_link(&link,false).unwrap().local_settings.unwrap().origin,origin);
        for bad in [format!("{origin}.evil.test"),format!("{origin}/path"),format!("{origin}?x=1"),"https://evil.test".into()] {
            assert!(allowed_web_origin(&bad,false).is_none());
        }
    }

    #[test]
    fn rejects_bad_origins_and_extra_parameters() {
        let link = format!("competitive16-helper://join/12345678-1234-4234-8234-123456789abc?api=https%3A%2F%2Feuw.16competitive.papamo.dev.evil.test&handoff={}", "a".repeat(43));
        assert!(parse_launch_link(&link, false).is_none());
        assert!(parse_launch_link(&(link + "&password=secret"), false).is_none());
    }
}

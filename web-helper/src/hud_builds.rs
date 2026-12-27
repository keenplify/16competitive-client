//! Which NextClient versions our HUD file is used on.
//!
//! A version we have not met is tried once: when one player's game joins its match with
//! our HUD, the server turns it on for everyone. When it does not load, that player's
//! game goes back to NextClient's own file and the version stays without our HUD.
//! Only the hashes of the two files are sent.
use serde_json::{json, Value};
use std::{io::Read, path::Path, sync::Mutex, time::{Duration, Instant}};

/// Console only, by the owner's choice: no toast and no launcher message.
pub(crate) const UNAVAILABLE_NOTICE: &str = "Custom HUD isn't available for this game version yet. You can still play.";

/// How long the game gets to load our module after it has started.
const LOAD_GRACE: Duration = Duration::from_secs(45);
/// A player who leaves this long after the start without ever joining did not get in.
const JOIN_GRACE: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct HudBuild {
    /// Our file.
    pub bridge: String,
    /// The NextClient file it replaces.
    pub original: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Status {
    /// Shipped with this helper as a pair that works. Nothing to report.
    Known,
    Approved,
    Trial,
    Blocked,
}

/// The build that failed in this process. It must not be tried again right after, even
/// when it works for other players or the report did not reach the server.
static FAILED_HERE: Mutex<Option<HudBuild>> = Mutex::new(None);

pub(crate) fn status(api: &str, token: &str, build: &HudBuild) -> Status {
    if FAILED_HERE.lock().is_ok_and(|failed| failed.as_ref() == Some(build)) { return Status::Blocked; }
    if known(&build.original) { return Status::Known; }
    match post(api, token, "check", json!({"bridgeSha256": build.bridge, "originalSha256": build.original})) {
        Ok(reply) => parse_status(&reply),
        // No answer is not an approval. The match is played without our HUD.
        Err(()) => Status::Blocked,
    }
}

fn parse_status(reply: &Value) -> Status {
    match reply["status"].as_str() {
        Some("approved") => Status::Approved,
        Some("trial") => Status::Trial,
        _ => Status::Blocked,
    }
}

/// Versions that were checked before this helper was released. Our file changes with
/// every release, so these are matched by the NextClient file alone.
fn known(original: &str) -> bool {
    let catalog: std::collections::HashMap<String, Vec<String>> =
        serde_json::from_str(include_str!("../../src/renderer/public/nextclient-compatibility.json")).unwrap_or_default();
    catalog.values().flatten().any(|hash| hash == original)
        || crate::native_bundle::fork_client_sha256().as_deref() == Some(original)
}

fn post(api: &str, token: &str, action: &str, body: Value) -> Result<Value, ()> {
    if competitive16_web_helper::allowed_api_origin(api, cfg!(debug_assertions)).as_deref() != Some(api) { return Err(()); }
    let response = crate::tls::agent_builder().redirects(0).timeout(Duration::from_secs(5)).build()
        .post(&format!("{api}/hud-builds/{action}"))
        .set("Authorization", &format!("Bearer {token}"))
        .send_json(body).map_err(|_| ())?;
    let mut bytes = Vec::new();
    response.into_reader().take(4096).read_to_end(&mut bytes).map_err(|_| ())?;
    serde_json::from_slice(&bytes).map_err(|_| ())
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Verdict { Undecided, Loaded, Failed }

/// Follows one launch of a build that did not ship as known to work.
pub(crate) struct Watch {
    build: HudBuild,
    started: Instant,
    done: bool,
}

impl Watch {
    pub(crate) fn new(build: HudBuild) -> Self { Self { build, started: Instant::now(), done: false } }

    /// The module writes this once the game is connected with the match identity our file gave it.
    fn joined(session: &Path) -> bool {
        crate::launch_diagnostics::game_joined(session)
    }

    /// Call while the game runs. `module_loaded` is None when Windows would not say.
    pub(crate) fn poll(&mut self, session: &Path, module_loaded: impl FnOnce() -> Option<bool>) -> Verdict {
        if self.done { return Verdict::Undecided; }
        let verdict = if Self::joined(session) { Verdict::Loaded }
            else if self.started.elapsed() >= LOAD_GRACE && module_loaded() == Some(false) { Verdict::Failed }
            else { Verdict::Undecided };
        self.done = verdict != Verdict::Undecided;
        verdict
    }

    /// Call once when the game has closed by itself.
    pub(crate) fn closed(&mut self, session: &Path, crashed: bool) -> Verdict {
        if self.done { return Verdict::Undecided; }
        self.done = true;
        closed_verdict(Self::joined(session), crashed, self.started.elapsed())
    }

    /// Sends the result without holding up the game loop.
    pub(crate) fn report(&self, api: &str, token: &str, loaded: bool) -> std::thread::JoinHandle<()> {
        if !loaded {
            if let Ok(mut failed) = FAILED_HERE.lock() { *failed = Some(self.build.clone()); }
        }
        let (api, token) = (api.to_owned(), token.to_owned());
        let body = json!({"bridgeSha256": self.build.bridge, "originalSha256": self.build.original, "loaded": loaded});
        std::thread::spawn(move || {
            for _ in 0..2 {
                if post(&api, &token, "result", body.clone()).is_ok() { return; }
            }
            eprintln!("HUD compatibility result could not be sent");
        })
    }
}

fn closed_verdict(joined: bool, crashed: bool, ran: Duration) -> Verdict {
    if joined { Verdict::Loaded }
    else if crashed || ran >= JOIN_GRACE { Verdict::Failed }
    // Closed by the player before the match could start: says nothing about the HUD.
    else { Verdict::Undecided }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(name: &str) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!("16c-hud-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&path).unwrap();
        path
    }
    fn watch(age: Duration) -> Watch {
        let mut watch = Watch::new(HudBuild { bridge: "a".repeat(64), original: "b".repeat(64) });
        watch.started = Instant::now().checked_sub(age).unwrap();
        watch
    }

    #[test]
    fn joining_the_match_is_the_only_proof_of_success() {
        let path = session("joined");
        let mut early = watch(Duration::ZERO);
        assert_eq!(early.poll(&path, || Some(false)), Verdict::Undecided);
        std::fs::write(path.join("join-token-initial.fp"), "none").unwrap();
        assert_eq!(early.poll(&path, || Some(true)), Verdict::Undecided);
        std::fs::write(path.join("join-token-verified.fp"), "0123456789ab").unwrap();
        assert_eq!(early.poll(&path, || Some(true)), Verdict::Loaded);
        // Reported once; a crash later in the match does not undo it.
        assert_eq!(early.poll(&path, || Some(true)), Verdict::Undecided);
        assert_eq!(early.closed(&path, true), Verdict::Undecided);
        std::fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn a_module_that_never_loads_fails_but_an_unknown_state_does_not() {
        let path = session("missing");
        assert_eq!(watch(LOAD_GRACE).poll(&path, || None), Verdict::Undecided);
        assert_eq!(watch(LOAD_GRACE).poll(&path, || Some(true)), Verdict::Undecided);
        assert_eq!(watch(LOAD_GRACE).poll(&path, || Some(false)), Verdict::Failed);
        std::fs::remove_dir_all(path).unwrap();
    }

    #[test]
    fn a_crash_before_joining_fails_and_an_early_exit_says_nothing() {
        assert_eq!(closed_verdict(false, true, Duration::ZERO), Verdict::Failed);
        assert_eq!(closed_verdict(false, false, Duration::from_secs(5)), Verdict::Undecided);
        assert_eq!(closed_verdict(false, false, JOIN_GRACE), Verdict::Failed);
        assert_eq!(closed_verdict(true, true, Duration::ZERO), Verdict::Loaded);
    }

    #[test]
    fn versions_shipped_as_working_need_no_answer_and_anything_unclear_is_blocked() {
        assert!(known("5c10a4c8be25bd037072832bbaa0d4393c03c81786bfbc8f88298993866e55c5"));
        assert!(!known(&"c".repeat(64)));
        assert_eq!(parse_status(&json!({"status":"approved"})), Status::Approved);
        assert_eq!(parse_status(&json!({"status":"trial"})), Status::Trial);
        for reply in [json!({"status":"blocked"}), json!({"status":"new"}), json!({}), json!([])] {
            assert_eq!(parse_status(&reply), Status::Blocked);
        }
    }

    #[test]
    fn a_build_that_failed_here_is_not_tried_again() {
        let build = HudBuild { bridge: "d".repeat(64), original: "e".repeat(64) };
        Watch::new(build.clone()).report("invalid", "token", false).join().unwrap();
        assert_eq!(status("invalid", "token", &build), Status::Blocked);
        *FAILED_HERE.lock().unwrap() = None;
    }
}

use std::collections::BTreeMap;

fn arguments(bytes: &[u8]) -> Result<Vec<String>, String> {
    #[derive(serde::Deserialize)]
    struct Profile {
        cvars: BTreeMap<String, f64>,
    }
    let profile: Profile = serde_json::from_slice(bytes).map_err(|_| "INVALID_CVARS")?;
    let ranges: BTreeMap<String, [f64; 2]> =
        serde_json::from_str(include_str!("../../src/shared/goldsrc-cvars.json"))
            .map_err(|_| "INVALID_CVAR_CATALOG")?;
    let mut args = Vec::new();
    let right_hand = profile.cvars.get("cl_righthand").copied();
    for (name, value) in profile.cvars {
        let [min, max] = *ranges.get(&name).ok_or("INVALID_CVAR")?;
        let text = value.to_string();
        if !(min..=max).contains(&value)
            || !text.bytes().all(|b| b.is_ascii_digit() || b == b'.')
            || text
                .split_once('.')
                .is_some_and(|(_, decimals)| decimals.len() > 6)
            || (matches!(
                name.as_str(),
                "net_graph"
                    | "cl_showfps"
                    | "hud_centerid"
                    | "cl_righthand"
                    | "cl_dynamiccrosshair"
                    | "cl_crosshair_translucent"
            ) && value.fract() != 0.0)
        {
            return Err("INVALID_CVAR_VALUE".into());
        }
        args.extend([format!("+{name}"), text]);
    }
    args.extend(handedness(right_hand));
    Ok(args)
}

// Some repacks ship `setinfo lefthand 1`. Play right-handed unless the
// player chose left-handed (`cl_righthand 0`) in their account settings.
fn handedness(right_hand: Option<f64>) -> [String; 3] {
    let left = if right_hand == Some(0.0) { "1" } else { "0" };
    ["+setinfo".into(), "lefthand".into(), left.into()]
}

#[cfg(windows)]
pub fn config_commands(validated_args: &[String]) -> String {
    // Values are validated numbers, so every `+` token starts a new command.
    let mut commands = String::new();
    for arg in validated_args {
        match arg.strip_prefix('+') {
            Some(command) => {
                if !commands.is_empty() { commands.push('\n'); }
                commands.push_str(command);
            }
            None => { commands.push(' '); commands.push_str(arg); }
        }
    }
    if !commands.is_empty() { commands.push('\n'); }
    commands
}

fn fetch(api: &str, token: &str) -> Result<Vec<String>, String> {
    let agent = crate::assets::api_with_timeout(api, token, std::time::Duration::from_secs(5))?;
    let bytes = crate::assets::request(&agent, &format!("{api}/auth/goldsrc-cvars/"), token, 4096)?;
    arguments(&bytes)
}

// A missing preference endpoint during a rolling release must not prevent joining a match.
pub fn load(api: &str, token: &str) -> Vec<String> {
    fetch(api, token).unwrap_or_else(|_| {
        eprintln!("GoldSrc account settings unavailable; continuing with game defaults");
        handedness(None).into()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn startup_arguments_only_contain_known_numeric_assignments() {
        assert_eq!(
            arguments(br#"{"cvars":{"cl_sidespeed":400,"sensitivity":2.5}}"#).unwrap(),
            ["+cl_sidespeed", "400", "+sensitivity", "2.5", "+setinfo", "lefthand", "0"]
        );
        for profile in [
            r#"{"cvars":{"exec":1}}"#,
            r#"{"cvars":{"volume":2}}"#,
            r#"{"cvars":{"cl_forwardspeed":"400;quit"}}"#,
        ] {
            assert!(arguments(profile.as_bytes()).is_err());
        }
    }

    #[test]
    fn lefthand_defaults_to_right_unless_the_player_chose_left() {
        let tail = |profile: &str| arguments(profile.as_bytes()).unwrap()[..].last_chunk::<3>().unwrap().clone();
        assert_eq!(tail(r#"{"cvars":{}}"#), ["+setinfo", "lefthand", "0"]);
        assert_eq!(tail(r#"{"cvars":{"cl_righthand":1}}"#), ["+setinfo", "lefthand", "0"]);
        assert_eq!(tail(r#"{"cvars":{"cl_righthand":0}}"#), ["+setinfo", "lefthand", "1"]);
        assert_eq!(handedness(None), ["+setinfo", "lefthand", "0"]);
    }

    #[cfg(windows)]
    #[test]
    fn config_commands_keep_multi_word_commands_together() {
        let args = arguments(br#"{"cvars":{"sensitivity":2.5}}"#).unwrap();
        assert_eq!(config_commands(&args), "sensitivity 2.5\nsetinfo lefthand 0\n");
    }
}

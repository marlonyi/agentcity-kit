//! Reads the "desktop" section of ~/.agentcity/config.json (same rules as src/config.ts).
use std::path::PathBuf;

pub const DEFAULT_SHORTCUT: &str = "CommandOrControl+Shift+A";
pub const DEFAULT_PORT: u16 = 4317;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DesktopConfig {
    pub shortcut: String,
    pub lang: Option<String>,
}

pub fn agentcity_home() -> PathBuf {
    if let Ok(h) = std::env::var("AGENTCITY_HOME") {
        if !h.is_empty() {
            return PathBuf::from(h);
        }
    }
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".agentcity")
}

pub fn port() -> u16 {
    std::env::var("AGENTCITY_PORT").ok().and_then(|p| p.parse::<u16>().ok()).filter(|p| *p > 0).unwrap_or(DEFAULT_PORT)
}

const MODS: &[&str] = &["commandorcontrol", "cmdorctrl", "command", "cmd", "control", "ctrl", "alt", "option", "shift", "super", "meta"];

pub fn is_valid_shortcut(s: &str) -> bool {
    let parts: Vec<&str> = s.split('+').map(str::trim).collect();
    if parts.len() < 2 || parts.iter().any(|p| p.is_empty()) {
        return false;
    }
    let (key, mods) = parts.split_last().expect("len >= 2");
    mods.iter().all(|m| MODS.contains(&m.to_lowercase().as_str())) && !MODS.contains(&key.to_lowercase().as_str())
}

pub fn parse(json: &serde_json::Value) -> DesktopConfig {
    let d = json.get("desktop");
    let shortcut = d
        .and_then(|d| d.get("shortcut"))
        .and_then(|s| s.as_str())
        .filter(|s| is_valid_shortcut(s))
        .unwrap_or(DEFAULT_SHORTCUT)
        .to_string();
    let lang = d.and_then(|d| d.get("lang")).and_then(|l| l.as_str()).filter(|l| *l == "es" || *l == "en").map(String::from);
    DesktopConfig { shortcut, lang }
}

pub fn load() -> DesktopConfig {
    let path = agentcity_home().join("config.json");
    let json = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::Value::Null);
    parse(&json)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts() {
        assert!(is_valid_shortcut("CommandOrControl+Shift+A"));
        assert!(!is_valid_shortcut("A"));
        assert!(!is_valid_shortcut("Shift+Ctrl"));
    }

    #[test]
    fn parse_config() {
        let c = parse(&serde_json::json!({ "desktop": { "shortcut": "Alt+K", "lang": "es" } }));
        assert_eq!(c, DesktopConfig { shortcut: "Alt+K".into(), lang: Some("es".into()) });
        assert_eq!(parse(&serde_json::Value::Null).shortcut, DEFAULT_SHORTCUT);
    }
}

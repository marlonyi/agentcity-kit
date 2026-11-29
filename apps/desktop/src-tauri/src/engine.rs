//! Loopback-only client for the engine protocol (packages/spec/src/protocol.ts) and the sidecar process.
use serde_json::Value;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Approval {
    pub request_id: String,
    pub action: String,
    pub target: Option<String>,
}

pub struct Engine {
    pub base: String,
    agent: ureq::Agent,
}

impl Engine {
    pub fn new(port: u16) -> Self {
        let agent = ureq::AgentBuilder::new().timeout(Duration::from_millis(1500)).build();
        Engine { base: format!("http://127.0.0.1:{port}"), agent }
    }

    fn get(&self, path: &str) -> Option<Value> {
        self.agent.get(&format!("{}{}", self.base, path)).call().ok()?.into_json().ok()
    }

    /// true when an AgentCity engine answers: it is reused instead of spawning another one.
    pub fn is_running(&self) -> bool {
        self.get("/health").map(|h| h["ok"] == Value::Bool(true) && h["name"] == "agentcity-engine").unwrap_or(false)
    }

    pub fn approvals(&self) -> Vec<Approval> {
        self.get("/approvals").map(|v| parse_approvals(&v)).unwrap_or_default()
    }

    /// Ids of sessions that have not ended and are not paused.
    pub fn active_sessions(&self) -> Vec<String> {
        self.get("/sessions").map(|v| active_session_ids(&v)).unwrap_or_default()
    }

    pub fn pause_all(&self) -> usize {
        let mut n = 0;
        for id in self.active_sessions() {
            let url = format!("{}/sessions/{}/control", self.base, id);
            if self.agent.post(&url).send_json(serde_json::json!({ "type": "pause" })).is_ok() {
                n += 1;
            }
        }
        n
    }
}

pub fn parse_approvals(v: &Value) -> Vec<Approval> {
    let Some(arr) = v.as_array() else { return vec![] };
    arr.iter()
        .filter_map(|a| {
            let id = a.get("requestId")?.as_str().filter(|s| !s.is_empty())?;
            let step = &a["event"]["step"];
            Some(Approval {
                request_id: id.to_string(),
                action: step["action"].as_str().unwrap_or("tool").to_string(),
                target: step["target"].as_str().map(String::from),
            })
        })
        .collect()
}

pub fn active_session_ids(v: &Value) -> Vec<String> {
    let Some(arr) = v.as_array() else { return vec![] };
    arr.iter()
        .filter(|s| s.get("endedAt").map_or(true, Value::is_null) && s["paused"] != Value::Bool(true))
        .filter_map(|s| s["id"].as_str().map(String::from))
        .collect()
}

/// Gate URL: only shows the approval gate, never decides.
pub fn gate_url(base: &str, request_id: Option<&str>) -> String {
    match request_id {
        Some(id) => format!("{base}/?view=control&approval={}", encode(id)),
        None => format!("{base}/?view=control"),
    }
}

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

/// Starts `agentcity start` (the CLI from npm). Returns None when the CLI is not installed.
pub fn spawn_cli(port: u16) -> Option<Child> {
    let bin = if cfg!(windows) { "agentcity.cmd" } else { "agentcity" };
    let mut cmd = Command::new(bin);
    cmd.arg("start").env("AGENTCITY_PORT", port.to_string()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd.spawn().ok()
}

/// Stops the sidecar we started (never an engine we merely reused).
pub fn stop(mut child: Child) {
    #[cfg(windows)]
    {
        // agentcity.cmd runs node as a child of cmd.exe: kill the whole tree.
        let _ = Command::new("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_approvals() {
        let v = json!([{ "requestId": "a", "event": { "step": { "action": "Bash", "target": "ls" } } }, { "requestId": "" }, 3]);
        assert_eq!(parse_approvals(&v), vec![Approval { request_id: "a".into(), action: "Bash".into(), target: Some("ls".into()) }]);
        assert!(parse_approvals(&json!({})).is_empty());
    }

    #[test]
    fn active_sessions() {
        let v = json!([{ "id": "s1" }, { "id": "s2", "endedAt": "x" }, { "id": "s3", "paused": true }]);
        assert_eq!(active_session_ids(&v), vec!["s1".to_string()]);
    }

    #[test]
    fn gate() {
        assert_eq!(gate_url("http://127.0.0.1:4317", Some("r 1")), "http://127.0.0.1:4317/?view=control&approval=r%201");
    }
}

//! Mirror of src/tray-state.ts (tested on both sides).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Es,
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IconKind {
    Normal,
    Amber,
    Offline,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrayState {
    pub icon: IconKind,
    pub tooltip: String,
    pub open: &'static str,
    pub pause_all: &'static str,
    pub approvals: String,
    pub quit: &'static str,
    pub approvals_enabled: bool,
    pub pause_enabled: bool,
}

struct Text {
    open: &'static str,
    pause_all: &'static str,
    approvals: &'static str,
    quit: &'static str,
    offline: &'static str,
    idle: &'static str,
}

const ES: Text = Text { open: "Abrir", pause_all: "Pausar todas las sesiones", approvals: "Aprobaciones pendientes", quit: "Salir", offline: "engine detenido", idle: "sin aprobaciones pendientes" };
const EN: Text = Text { open: "Open", pause_all: "Pause all sessions", approvals: "Pending approvals", quit: "Quit", offline: "engine stopped", idle: "no pending approvals" };

pub fn detect_lang(locale: Option<&str>) -> Lang {
    match locale {
        Some(l) if l.to_lowercase().starts_with("es") => Lang::Es,
        _ => Lang::En,
    }
}

pub fn compute(online: bool, pending: usize, active_sessions: usize, lang: Lang) -> TrayState {
    let t = if lang == Lang::Es { &ES } else { &EN };
    let icon = if !online { IconKind::Offline } else if pending > 0 { IconKind::Amber } else { IconKind::Normal };
    let status = if !online { t.offline.to_string() } else if pending > 0 { format!("{}: {}", t.approvals, pending) } else { t.idle.to_string() };
    TrayState {
        icon,
        tooltip: format!("AgentCity: {status}"),
        open: t.open,
        pause_all: t.pause_all,
        approvals: format!("{} ({})", t.approvals, pending),
        quit: t.quit,
        approvals_enabled: online && pending > 0,
        pause_enabled: online && active_sessions > 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn amber_with_pending() {
        let s = compute(true, 2, 1, Lang::Es);
        assert_eq!(s.icon, IconKind::Amber);
        assert_eq!(s.approvals, "Aprobaciones pendientes (2)");
        assert!(s.approvals_enabled && s.pause_enabled);
    }

    #[test]
    fn normal_and_offline() {
        assert_eq!(compute(true, 0, 0, Lang::En).icon, IconKind::Normal);
        let off = compute(false, 3, 2, Lang::En);
        assert_eq!(off.icon, IconKind::Offline);
        assert!(!off.pause_enabled);
    }

    #[test]
    fn lang() {
        assert_eq!(detect_lang(Some("es-CO")), Lang::Es);
        assert_eq!(detect_lang(Some("en-US")), Lang::En);
        assert_eq!(detect_lang(None), Lang::En);
    }
}

//! AgentCity desktop shell (Tauri v2): window, engine sidecar, tray, notifications and global shortcut.
//! Never decides an approval: every path only opens the approval gate in the control room.
mod config;
mod engine;
mod tray_state;

use std::collections::HashSet;
use std::process::Child;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_notification::NotificationExt;

use tray_state::{IconKind, Lang};

const TRAY_ID: &str = "agentcity-tray";
const WINDOW: &str = "main";
const POLL: Duration = Duration::from_secs(2);
/// Desktop notifications do not report clicks (the Actions API is mobile only), so a focus shortly after a
/// notification is taken as "the user clicked it" and opens that approval's gate.
const NOTIFY_FOCUS_WINDOW: Duration = Duration::from_secs(30);

static ICON_NORMAL: &[u8] = include_bytes!("../icons/tray-normal.png");
static ICON_AMBER: &[u8] = include_bytes!("../icons/tray-amber.png");

struct Shared {
    engine: engine::Engine,
    port: u16,
    lang: Lang,
    sidecar: Mutex<Option<Child>>,
    last_notified: Mutex<Option<(String, Instant)>>,
    first_pending: Mutex<Option<String>>,
    on_engine: AtomicBool,
}

struct Items {
    pause: MenuItem<Wry>,
    approvals: MenuItem<Wry>,
}

fn is_allowed_url(url: &Url, port: u16) -> bool {
    match url.scheme() {
        "tauri" => true,
        "http" | "https" | "ws" => match url.host_str() {
            // Windows/Android serve the bundled splash from http://tauri.localhost.
            Some("tauri.localhost") => true,
            Some("127.0.0.1") | Some("localhost") => url.port() == Some(port),
            _ => false,
        },
        _ => false,
    }
}

fn show_main(app: &AppHandle, url: Option<String>) {
    let Some(w) = app.get_webview_window(WINDOW) else { return };
    if let Some(u) = url.and_then(|u| Url::parse(&u).ok()) {
        let _ = w.navigate(u);
    }
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
}

fn open_gate(app: &AppHandle, shared: &Shared, request_id: Option<String>) {
    let url = if shared.engine.is_running() { Some(engine::gate_url(&shared.engine.base, request_id.as_deref())) } else { None };
    show_main(app, url);
}

fn lang_text(lang: Lang, es: &str, en: &str) -> String {
    if lang == Lang::Es { es.into() } else { en.into() }
}

pub fn run() {
    let cfg = config::load();
    let port = config::port();
    let lang = match cfg.lang.as_deref() {
        Some("es") => Lang::Es,
        Some("en") => Lang::En,
        _ => tray_state::detect_lang(sys_locale::get_locale().as_deref()),
    };
    let shared = Arc::new(Shared {
        engine: engine::Engine::new(port),
        port,
        lang,
        sidecar: Mutex::new(None),
        last_notified: Mutex::new(None),
        first_pending: Mutex::new(None),
        on_engine: AtomicBool::new(false),
    });

    let mut builder = tauri::Builder::default().plugin(tauri_plugin_notification::init());
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_global_shortcut::Builder::new().build());
    }

    let setup_shared = shared.clone();
    let app = builder
        .setup(move |app| {
            let shared = setup_shared;

            // 1. Engine: reuse one already on the port, else start `agentcity start` as a sidecar.
            if !shared.engine.is_running() {
                *shared.sidecar.lock().unwrap() = engine::spawn_cli(shared.port);
            }

            // 2. Main window: local splash first, navigation restricted to the splash and the local engine.
            let nav_port = shared.port;
            let win = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into()))
                .title("AgentCity")
                .inner_size(1280.0, 800.0)
                .min_inner_size(800.0, 520.0)
                .on_navigation(move |url| is_allowed_url(url, nav_port))
                .build()?;
            let focus_shared = shared.clone();
            let focus_handle = app.handle().clone();
            let win_clone = win.clone();
            win.on_window_event(move |ev| match ev {
                WindowEvent::CloseRequested { api, .. } => {
                    // Closing the window keeps AgentCity in the tray; "Quit" exits.
                    api.prevent_close();
                    let _ = win_clone.hide();
                }
                WindowEvent::Focused(true) => {
                    let hit = focus_shared.last_notified.lock().unwrap().take().filter(|(_, t)| t.elapsed() < NOTIFY_FOCUS_WINDOW);
                    if let Some((id, _)) = hit {
                        open_gate(&focus_handle, &focus_shared, Some(id));
                    }
                }
                _ => {}
            });

            // 3. Tray.
            let st = tray_state::compute(false, 0, 0, shared.lang);
            let open = MenuItem::with_id(app, "open", st.open, true, None::<&str>)?;
            let pause = MenuItem::with_id(app, "pause", st.pause_all, false, None::<&str>)?;
            let approvals = MenuItem::with_id(app, "approvals", &st.approvals, false, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", st.quit, true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&open, &approvals, &pause, &sep, &quit])?;
            let menu_shared = shared.clone();
            TrayIconBuilder::with_id(TRAY_ID)
                .icon(Image::from_bytes(ICON_NORMAL)?)
                .tooltip(&st.tooltip)
                .menu(&menu)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => show_main(app, None),
                    "approvals" => {
                        let first = menu_shared.first_pending.lock().unwrap().clone();
                        open_gate(app, &menu_shared, first);
                    }
                    "pause" => {
                        let s = menu_shared.clone();
                        std::thread::spawn(move || {
                            s.engine.pause_all();
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            let items = Items { pause, approvals };

            // 4. Global shortcut (configurable in ~/.agentcity/config.json → desktop.shortcut).
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
                let register = |s: &str| app.global_shortcut().on_shortcut(s, |app, _sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        show_main(app, None);
                    }
                });
                if register(&cfg.shortcut).is_err() && cfg.shortcut != config::DEFAULT_SHORTCUT {
                    let _ = register(config::DEFAULT_SHORTCUT);
                }
            }

            // 5. Poll the engine: tray state, navigation to the control room and approval notifications.
            let handle = app.handle().clone();
            let poll_shared = shared.clone();
            std::thread::spawn(move || poll_loop(handle, poll_shared, items));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building AgentCity desktop");

    app.run(move |_app, event| {
        if let RunEvent::Exit = event {
            // Only stops what we started; a reused engine keeps running.
            if let Some(child) = shared.sidecar.lock().unwrap().take() {
                engine::stop(child);
            }
        }
    });
}

fn poll_loop(app: AppHandle, shared: Arc<Shared>, items: Items) {
    let mut seen: HashSet<String> = HashSet::new();
    let mut last_icon: Option<IconKind> = None;
    loop {
        let online = shared.engine.is_running();
        let (approvals, active) = if online { (shared.engine.approvals(), shared.engine.active_sessions().len()) } else { (vec![], 0) };

        if online && !shared.on_engine.swap(true, Ordering::SeqCst) {
            show_main_url(&app, format!("{}/?view=control", shared.engine.base));
        } else if !online {
            shared.on_engine.store(false, Ordering::SeqCst);
        }

        let st = tray_state::compute(online, approvals.len(), active, shared.lang);
        let _ = items.approvals.set_text(&st.approvals);
        let _ = items.approvals.set_enabled(st.approvals_enabled);
        let _ = items.pause.set_enabled(st.pause_enabled);
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_tooltip(Some(&st.tooltip));
            if last_icon != Some(st.icon) {
                let bytes = if st.icon == IconKind::Amber { ICON_AMBER } else { ICON_NORMAL };
                if let Ok(img) = Image::from_bytes(bytes) {
                    let _ = tray.set_icon(Some(img));
                }
                last_icon = Some(st.icon);
            }
        }
        *shared.first_pending.lock().unwrap() = approvals.first().map(|a| a.request_id.clone());

        for a in approvals.iter().filter(|a| !seen.contains(&a.request_id)) {
            let title = lang_text(shared.lang, "AgentCity: aprobación pendiente", "AgentCity: approval pending");
            let hint = lang_text(shared.lang, "Abre AgentCity para decidir.", "Open AgentCity to decide.");
            let body = format!("{} {}\n{}", a.action, a.target.as_deref().unwrap_or(""), hint);
            if app.notification().builder().title(title).body(body.trim()).show().is_ok() {
                *shared.last_notified.lock().unwrap() = Some((a.request_id.clone(), Instant::now()));
            }
        }
        seen = approvals.into_iter().map(|a| a.request_id).collect();
        std::thread::sleep(POLL);
    }
}

/// Moves the window to the engine's control room without stealing focus.
fn show_main_url(app: &AppHandle, url: String) {
    if let (Some(w), Ok(u)) = (app.get_webview_window(WINDOW), Url::parse(&url)) {
        let _ = w.navigate(u);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_is_loopback_only() {
        let ok = |s: &str| is_allowed_url(&Url::parse(s).unwrap(), 4317);
        assert!(ok("http://127.0.0.1:4317/?view=control"));
        assert!(ok("tauri://localhost/index.html"));
        assert!(ok("http://tauri.localhost/index.html"));
        assert!(!ok("http://127.0.0.1:9999/"));
        assert!(!ok("https://example.com/"));
    }
}

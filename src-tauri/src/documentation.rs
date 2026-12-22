use std::process::Command;

use tauri::{
    webview::NewWindowResponse, AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder,
};

const WINDOW_LABEL: &str = "documentation";
const BUNDLED_PAGES_HOST: &str = "tauri.localhost";

#[tauri::command]
pub async fn open_documentation(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
        return window
            .unminimize()
            .and_then(|()| window.set_focus())
            .map_err(|error| error.to_string());
    }
    WebviewWindowBuilder::new(
        &app,
        WINDOW_LABEL,
        WebviewUrl::App("docs/index.html".into()),
    )
    .title("Bitphase Documentation")
    .inner_size(1100.0, 800.0)
    .use_https_scheme(true)
    .on_new_window(|url, _features| {
        open_in_browser(&url);
        NewWindowResponse::Deny
    })
    .build()
    .map(|_| ())
    .map_err(|error| error.to_string())
}

fn open_in_browser(url: &Url) {
    let is_web_page = matches!(url.scheme(), "http" | "https");
    if !is_web_page || url.host_str() == Some(BUNDLED_PAGES_HOST) {
        return;
    }
    if let Err(error) = browser_command().arg(url.as_str()).spawn() {
        eprintln!("Could not open {url}: {error}");
    }
}

#[cfg(target_os = "windows")]
fn browser_command() -> Command {
    let mut command = Command::new("rundll32");
    command.arg("url.dll,FileProtocolHandler");
    command
}

#[cfg(target_os = "macos")]
fn browser_command() -> Command {
    Command::new("open")
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn browser_command() -> Command {
    Command::new("xdg-open")
}

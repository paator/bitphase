#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod midi;

use tauri::{
    menu::{Menu, MenuItem, Submenu},
    Emitter, Manager,
};

const CHECK_FOR_UPDATES: &str = "check-for-updates";
#[cfg(target_os = "macos")]
const QUIT: &str = "quit-bitphase";

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            app.manage(midi::MidiSelection::start(app.handle().clone())?);
            Ok(())
        })
        .menu(|app| {
            let check = MenuItem::with_id(
                app,
                CHECK_FOR_UPDATES,
                "Check for Updates…",
                true,
                None::<&str>,
            )?;
            #[cfg(target_os = "macos")]
            let quit = MenuItem::with_id(app, QUIT, "Quit Bitphase", true, Some("Cmd+Q"))?;
            #[cfg(not(target_os = "macos"))]
            let quit = tauri::menu::PredefinedMenuItem::quit(app, None)?;
            let app_menu = Submenu::with_items(app, "Bitphase", true, &[&check, &quit])?;
            Menu::with_items(app, &[&app_menu])
        })
        .on_menu_event(|app, event| {
            #[cfg(target_os = "macos")]
            if event.id() == QUIT {
                app.exit(0);
                return;
            }
            if event.id() == CHECK_FOR_UPDATES {
                let _ = app.emit_to("main", CHECK_FOR_UPDATES, ());
            }
        })
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "macos")]
            if _window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
                    if _window.hide().is_ok() {
                        api.prevent_close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            midi::list_midi_inputs,
            midi::select_midi_input
        ])
        .build(tauri::generate_context!())
        .expect("could not build Bitphase")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = _event
            {
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        });
}

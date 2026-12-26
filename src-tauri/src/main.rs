#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod documentation;
mod midi;
mod save;

#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::{Manager, WebviewWindowBuilder};

#[cfg(target_os = "macos")]
const QUIT: &str = "quit-bitphase";

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            app.manage(midi::MidiSelection::start(app.handle().clone())?);
            WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .build()?;
            Ok(())
        });

    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| {
            let quit = MenuItem::with_id(app, QUIT, "Quit Bitphase", true, Some("Cmd+Q"))?;
            let app_menu = Submenu::with_items(app, "Bitphase", true, &[&quit])?;
            Menu::with_items(app, &[&app_menu])
        })
        .on_menu_event(|app, event| {
            if event.id() == QUIT {
                app.exit(0);
            }
        });

    builder
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "macos")]
            if _window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
                    if _window.hide().is_ok() {
                        api.prevent_close();
                    }
                }
            }
            #[cfg(not(target_os = "macos"))]
            if _window.label() == "main" && matches!(_event, tauri::WindowEvent::Destroyed) {
                _window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            documentation::open_documentation,
            midi::list_midi_inputs,
            midi::select_midi_input,
            save::save_file
        ])
        .build(tauri::generate_context!())
        .expect("could not build Bitphase")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                if let Some(window) = _app.get_webview_window("main") {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        });
}

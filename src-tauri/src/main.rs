#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod midi;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager,
};

const CHECK_FOR_UPDATES: &str = "check-for-updates";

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
            let quit = PredefinedMenuItem::quit(app, None)?;
            let app_menu = Submenu::with_items(app, "Bitphase", true, &[&check, &quit])?;
            Menu::with_items(app, &[&app_menu])
        })
        .on_menu_event(|app, event| {
            if event.id() == CHECK_FOR_UPDATES {
                let _ = app.emit_to("main", CHECK_FOR_UPDATES, ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            midi::list_midi_inputs,
            midi::select_midi_input
        ])
        .run(tauri::generate_context!())
        .expect("could not run Bitphase");
}

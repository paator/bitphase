use percent_encoding::percent_decode_str;
use tauri::{
    ipc::{InvokeBody, Request},
    Window,
};
use tauri_plugin_dialog::DialogExt;

/// Asks where to save the request body and writes it there. Returns false if cancelled.
#[tauri::command]
pub async fn save_file(window: Window, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(contents) = request.body() else {
        return Err("expected the file contents".into());
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .ok_or("expected a file name")?;
    let name = percent_decode_str(name)
        .decode_utf8()
        .map_err(|error| error.to_string())?;

    let mut dialog = window.dialog().file().set_file_name(name.as_ref());
    dialog = dialog.set_parent(&window);
    if let Some((_, extension)) = name.rsplit_once('.') {
        dialog = dialog.add_filter(format!("{} file", extension.to_uppercase()), &[extension]);
    }
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    std::fs::write(path, contents).map_err(|error| error.to_string())?;
    Ok(true)
}

use std::{
    sync::mpsc::{self, RecvTimeoutError, Sender},
    thread,
    time::Duration,
};

use midir::{MidiInput, MidiInputConnection};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const CLIENT_NAME: &str = "Bitphase";
const RESCAN_INTERVAL: Duration = Duration::from_millis(750);

pub struct MidiSelection(Sender<Option<String>>);

#[derive(Serialize)]
pub struct MidiInputInfo {
    id: String,
    name: String,
}

#[derive(Clone, Serialize)]
struct MidiMessage {
    id: String,
    data: [u8; 3],
}

impl MidiSelection {
    pub fn start(app: AppHandle) -> std::io::Result<Self> {
        let (sender, receiver) = mpsc::channel::<Option<String>>();
        thread::Builder::new()
            .name("bitphase-midi".into())
            .spawn(move || {
                let mut selected = None;
                let mut connection = None;

                loop {
                    let change = if selected.is_some() {
                        receiver.recv_timeout(RESCAN_INTERVAL)
                    } else {
                        receiver.recv().map_err(|_| RecvTimeoutError::Disconnected)
                    };
                    match change {
                        Ok(id) => {
                            if selected != id {
                                connection = None;
                                selected = id;
                            }
                        }
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                    if let Some(id) = selected.as_deref() {
                        refresh_connection(&app, id, &mut connection);
                    }
                }
            })?;
        Ok(Self(sender))
    }
}

fn refresh_connection(app: &AppHandle, id: &str, connection: &mut Option<MidiInputConnection<()>>) {
    let Ok(input) = MidiInput::new(CLIENT_NAME) else {
        return;
    };
    let Some(port) = input.find_port_by_id(id) else {
        *connection = None;
        return;
    };
    if connection.is_some() {
        return;
    }

    let app = app.clone();
    let id = id.to_owned();
    *connection = input
        .connect(
            &port,
            CLIENT_NAME,
            move |_, message, _| {
                if let [status @ 0x80..=0x9f, note, velocity, ..] = message {
                    let _ = app.emit_to(
                        "main",
                        "midi-note-message",
                        MidiMessage {
                            id: id.clone(),
                            data: [*status, *note, *velocity],
                        },
                    );
                }
            },
            (),
        )
        .ok();
}

#[tauri::command]
pub fn list_midi_inputs() -> Result<Vec<MidiInputInfo>, String> {
    let input = MidiInput::new(CLIENT_NAME).map_err(|error| error.to_string())?;
    Ok(input
        .ports()
        .iter()
        .map(|port| {
            let id = port.id();
            let name = input.port_name(port).unwrap_or_else(|_| id.clone());
            MidiInputInfo { id, name }
        })
        .collect())
}

#[tauri::command]
pub fn select_midi_input(
    id: Option<String>,
    selection: State<'_, MidiSelection>,
) -> Result<(), String> {
    selection.0.send(id).map_err(|error| error.to_string())
}

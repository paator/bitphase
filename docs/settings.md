# Settings

**Settings** in the menu holds your preferences for the app. They stay on your computer and are not part of a project. For the clock, tuning, and speed of a song, see [Chip settings](./chip-settings.md).

<img src="./images/settings.webp" alt="The Appearance settings" width="500">

**Save** keeps your changes, and **Dismiss** throws them away.

## General

| Setting                     | What it does                                                                              | Default |
| --------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| **Volume**                  | Volume of the whole app                                                                   | 60      |
| **Auto-enter Instrument**   | Writes the selected instrument next to each note you enter                                | On      |
| **Page Up/Down rows**       | How far Page Up and Page Down move, `1` to `256`                                          | 16      |
| **Mouse wheel rows**        | How far one notch of the mouse wheel moves, `1` to `64`                                   | 1       |
| **Show Preview Playground** | Shows the [preview](./instruments.md#preview) under the side panel                        | On      |
| **Preview Full Row**        | Plays every channel of the row when you enter a note. When off, only the channel you edit | On      |
| **Debug Mode**              | Shows a panel with playback details, and logs each row                                    | Off     |
| **Experimental features**   | Shows unfinished features, such as the [piano roll](./piano-roll.md)                      | Off     |

## Keyboard

Change any [shortcut](./keyboard.md) here, and choose your [MIDI keyboard](./keyboard.md#midi).

## Appearance

The top of this tab picks a color theme. You can make your own, and import or export themes as `.json` files.

| Setting                        | What it does                                                                      | Default        |
| ------------------------------ | --------------------------------------------------------------------------------- | -------------- |
| **Pattern Editor Font Size**   | `8` to `30`                                                                       | 14             |
| **Pattern Editor Font Family** | Font of the pattern editor                                                        | JetBrains Mono |
| **UI Font Family**             | Font of everything else                                                           | Fira Code      |
| **Channel Separator Width**    | Lines between the channels, `0` to `3`                                            | 1              |
| **Decimal Row Numbers**        | Counts rows as `10` instead of `0A`                                               | Off            |
| **Hexadecimal Numbers**        | Shows values of instruments and tables in hexadecimal                             | Off            |
| **Show Oscilloscopes**         | Shows the waveform of each channel                                                | On             |
| **Show Channel Volume Bars**   | Shows level meters under the channel names                                        | On             |
| **Selection Style**            | **Inverted** is easier to see, **Filled** is softer                               | Inverted       |
| **Piano roll ghost notes**     | Shows notes of the other channels in the piano roll                               | Off            |
| **Empty note alignment**       | Height of the dashes in empty notes. **Down-aligned** lines them up with the dots | Centered       |

## AY/YM

| Setting                       | What it does                                                                   | Default |
| ----------------------------- | ------------------------------------------------------------------------------ | ------- |
| **Envelope as Note**          | Shows envelope periods as [notes](./pattern-editor.md#envelope-as-note)        | Off     |
| **Classic Instrument Editor** | Shows the [mixer](./instruments.md#mixer) of AY instruments as a table of rows | Off     |

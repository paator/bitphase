# Getting started

## Open the tracker

Go to [bitphase.app](https://bitphase.app/). Bitphase runs in the browser, so there is nothing to download. To explore a finished project, choose **Help → Demo songs**.

### Install from the browser

You can install it as an app (PWA) so it opens in its own window:

- **Chrome / Edge / Brave:** open [bitphase.app](https://bitphase.app/), then use the install icon in the address bar, or **Menu → Cast, save, and share → Install page as app…** (wording varies by browser).
- **Safari (macOS):** open the site, then **File → Add to Dock**.

After install, launch Bitphase from your dock or app list like a normal application.

### Desktop app

There is also a desktop app for macOS, Windows, and Linux (AppImage). Get it from the [releases page](https://github.com/paator/bitphase/releases). It keeps its own copy of these docs, asks where to save each file, and finds new versions with **Help → Check for Updates…**.

### Phone view

On a phone, Bitphase opens a touch layout for patterns, instruments, tables and project details. Tap a cell to choose its keyboard. Hold a channel name for solo and virtual channels. See [Editing on a phone](./phone.md) for arranging, editing and playback, or open **Help → Touch controls** in the app.

Switch between **View → Phone view** and **View → Full editor**. The [piano roll](./piano-roll.md) and some settings are only in the full editor.

## Main areas

In the full editor, the pattern sits beside the order list and the instrument panel.

![The full editor with a demo song open](./images/overview.webp)

| Area                  | What it’s for                                                                      |
| --------------------- | ---------------------------------------------------------------------------------- |
| Pattern editor        | Enter notes, table arpeggios, volumes and effects                                  |
| Piano roll            | The same patterns on a pitch grid. Experimental; see [Piano roll](./piano-roll.md) |
| Order list            | Arrange which patterns play, and in what order                                     |
| Instruments           | Edit sound and behavior settings for instruments                                   |
| Tables                | Tables used by instruments and effects                                             |
| Project / chip fields | Title, author, notes, chip settings and more                                       |

## Create a project

1. Open **File → New → Project**. That clears the workspace to an empty project (no chips yet).
2. Add a chip from the empty-state buttons, or use **File → New → Chip**:
    - **AY/YM** - ZX Spectrum, Amstrad CPC, Atari ST. Recommended starting point
    - **2A03/2A07** - NES, Famicom
    - **SAA1099** - SAM Coupé, Creative Music System / Game Blaster
    - **YM2413/OPLL** - MSX2+ (MSX-MUSIC, FM-PAC), Japanese Master System
    - **YM2203** - TurboSound FM, PC-88. One chip with an FM part and an SSG part
3. You will now see the chip with an empty pattern, ready for notes, instruments, and effects.

You can also open an existing Bitphase project (`.btp`) with **File → Open**, or import a module with **File → Import Module** (`.vt2`, `.pt3`, `.taym`, `.psg`, `.ftm`, `.0cc`, `.dnm`, and E-Tracker `.cop` / `.etc` / `.saa` / `.sng` / `.m`).

## Projects and chips

A **project** holds one or more chips that play together.

![A project with two AY chips and one NES chip](./images/project-structure.svg)

- Each chip has its own patterns and its own columns.
- Chips of the same type share one list of [instruments](./instruments.md) and the same [chip settings](./chip-settings.md). Two AY chips, for example, always run at the same clock.
- All chips share the [order list](./order-list.md), the [tables](./tables.md), the speed, and the interrupt rate.
- In [PT3 compatibility mode](./import-export.md#pt3), each AY has its own order, instruments, and ornaments.
- You can mix chip types in one project, for example one AY and one NES.
- A **YM2203** is one chip with two parts, **FM** and **SSG**. They share one pattern editor. For TurboSound FM, add the YM2203 twice.

Bitphase's goal is to support real-life multi-chip setups related to AY chips, such as
**2×AY-3-8910 (TurboSound)**, **2×YM2203 (TurboSound FM)**, and **NES + Sunsoft 5B**.
The tracker does not enforce realistic combinations - keep real-life limits in mind if you want to export and play the song on actual hardware.

Use **File → New → Chip** to add another chip without starting a new project.

## Playback basics

| Action                 | Default shortcut |
| ---------------------- | ---------------- |
| Play / pause           | `Space`          |
| Play from beginning    | `F5`             |
| Play pattern (loop)    | `F6`             |
| Play from cursor       | `F7`             |
| Play solo / unmute all | `F8`             |

## Next steps

- Learn [note entry and shortcuts](./keyboard.md)
- Read the [pattern editor](./pattern-editor.md) overview
- Try the experimental [piano roll](./piano-roll.md)
- Arrange patterns in the [order list](./order-list.md)
- Make sounds with [instruments](./instruments.md) and [tables](./tables.md)
- Browse the [effects reference](./effects.md)
- Pick the clock, tuning, and stereo of your machine in the [chip settings](./chip-settings.md)
- Try a demo song under **Help → Demo songs**

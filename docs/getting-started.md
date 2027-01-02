# Getting started

## Running / Building

Bitphase can be accessed via [bitphase.app](https://bitphase.app/), which always contains the freshest codebase build. Alternatively you can make your own, self hosted build:

### Prerequisites

- **Node.js** (v18 or higher; v20 recommended)
- **pnpm** (v10.11.0 or higher)
- **Emscripten SDK** - required for building WebAssembly modules (AY, NES, SAA, YM2203, and YM2413/OPLL)
- **Git submodules** - the Ayumi emulator lives in `external/ayumi`. NES APU sources ship in `external/nsfplug`. SAA1099 sources ship in `external/saasound`. YM2203 and YM2413/OPLL sources ship in `external/ymfm`

### Installing Emscripten

1. Download and install Emscripten from [emscripten.org](https://emscripten.org/docs/getting_started/downloads.html)
2. Set the `EMSDK` environment variable to point to your Emscripten installation
3. Ensure `emcc` is available in your PATH

### Getting Started

1. **Clone the repository**

    ```bash
    git clone --recurse-submodules https://github.com/paator/bitphase.git
    cd bitphase
    ```

    If you already cloned without submodules:

    ```bash
    git submodule update --init --recursive
    ```

2. **Install dependencies**

    ```bash
    pnpm install
    ```

3. **Start the development server**

    ```bash
    pnpm dev
    ```

    This builds the WASM modules (Ayumi, NES, SAA, and ymfm) and starts Vite. You can also run `pnpm build:wasm` on its own when the C sources change.

4. **Open your browser**

    Navigate to `http://localhost:5173` (or the port shown in the terminal)

### Available Scripts

- `pnpm dev` - build WASM and start the development server with hot module replacement
- `pnpm build` - build WASM, the tracker production bundle, and the docs site into `dist/`
- `pnpm build:wasm` - build only the WebAssembly modules (`public/ay/ayumi.wasm`, `public/nes/*.wasm`, `public/saa/saasound.wasm`, `public/ymfm/ymfm.wasm`)
- `pnpm docs:dev` - run the VitePress docs site locally
- `pnpm docs:build` - build docs into `dist/docs`
- `pnpm preview` - preview the production tracker build locally
- `pnpm check` - run TypeScript and Svelte type checking
- `pnpm test` - run tests in watch mode
- `pnpm test:run` - run tests once
- `pnpm btp-to-wav` - export a `.btp` project to WAV from the command line
- `pnpm btp-to-psg` - export a `.btp` project to PSG from the command line
- `pnpm btp-to-taym` - export a `.btp` project to TAYM from the command line

## Open the tracker

Go to [bitphase.app](https://bitphase.app/). Bitphase runs in the browser, so there is nothing to download.

### Install from the browser

You can install it as an app (PWA) so it opens in its own window:

- **Chrome / Edge / Brave:** open [bitphase.app](https://bitphase.app/), then use the install icon in the address bar, or **Menu → Cast, save, and share → Install page as app…** (wording varies by browser).
- **Safari (macOS):** open the site, then **File → Add to Dock**.

After install, launch Bitphase from your dock or app list like a normal application.

### Desktop app

There is also a desktop app for macOS, Windows, and Linux (AppImage). Get it from the [releases page](https://github.com/paator/bitphase/releases). It keeps its own copy of these docs, asks where to save each file, and finds new versions with **Help → Check for Updates…**.

### Phone view

On a phone, Bitphase opens a touch layout with one screen each for the pattern, the instruments, the tables, and the details. Switch with **View → Phone view** and **View → Full editor**. **Help → Touch controls** lists the gestures:

| Where       | Gesture                                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Pattern     | Tap a cell to open its keyboard. Swipe to move through rows and channels. Hold, then drag to select        |
| Channels    | Tap a channel name to mute it. Hold it for solo, unmute all, and virtual channels                          |
| Order       | Swipe the number strip to browse. Tap a position to jump there. Hold and drag to move it                   |
| Player      | Tap **Player** beside the order strip to hide the keyboard, and **Edit** to bring it back                  |
| Instruments | Hold and drag to paint values. In the classic AY editor, tap a row number to set the loop, trim, or delete |

The [piano roll](./piano-roll.md) and some settings are only in the full editor.

![The pattern, instruments, and details screens of the phone view](./images/phone.webp)

## Main areas

Whether you built Bitphase yourself or opened bitphase.app, you see the following:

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

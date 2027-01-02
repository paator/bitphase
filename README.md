# Bitphase

<div align="center">
  <img src="public/logo.svg" alt="Logo" width="200"/>
  <br /><br />
  <img width="1395" height="932" alt="image" src="https://github.com/user-attachments/assets/c5d423ff-d31d-4211-81a9-0f21d9282698" />

</div>

[Bitphase](https://bitphase.app/)

A modern web-based chiptune tracker for composing on retro sound chips. A project can hold several chips that play together. It runs in the browser, on phones, and as a desktop app for macOS, Windows, and Linux.

- **AY-3-8910/YM2149F** - ZX Spectrum, MSX, Atari ST, and other 8-bit machines
- **2A03/2A07** - NES / Famicom. NTSC, PAL, or Dendy
- **SAA1099** - SAM Coupé and Creative Music System / Game Blaster
- **YM2203** - TurboSound FM for ZX Spectrum, and PC-88 machines. Three FM and three SSG channels in one pattern editor, with extended channel 3 and CSM
- **YM2413/OPLL** - MSX2+ (MSX-MUSIC, FM-PAC) and the Japanese Master System

User documentation lives in [`docs/`](docs/index.md) (`pnpm docs:dev`).

## Features

### Tracking

- Canvas-based pattern editor with order list
- Piano roll (experimental): draw, move, and resize notes on a pitch grid, with a lane for the other pattern fields. Turn it on under **Settings → Experimental features**, then **View → Piano roll**
- Field-based editing with selection, copy/cut/paste, and magic paste
- Virtual channels - map multiple pattern columns onto a single hardware channel
- Transpose, increment/decrement, and channel swap editing tools
- AY auto envelope and envelope-as-note modes
- Customizable keybindings

### Instruments and tables

- AY/YM instrument editor with tone, noise, envelope, and sample playback
- Timer effects (waveform, PWM, and related AY timer instruments)
- NES instrument editor for the five 2A03 channels: two pulses, triangle, noise, and DPCM
- SAA1099 instrument editor with stereo volume, tone, noise, and envelope macros
- YM2203 FM instrument editor with four operators, eight algorithms, and macros for every part of the voice. The SSG uses the AY/YM instruments
- YM2413/OPLL instrument editor with the 15 built-in patches, a visual editor for the custom FM voice, and macros for every part of it
- Tables (known as Ornaments in Vortex Tracker II)
- Built-in instrument presets
- Instrument preview playground

### Playback

- Play, pause, play from cursor, play pattern, and solo/mute controls
- Real-time channel oscilloscopes
- MIDI keyboard input for note entry

### Project I/O

- Open and save Bitphase projects (`.btp`)
- Import ProTracker 3 (`.pt3`), Vortex Tracker II (`.vt2`), TAYM (`.taym`), and PSG (`.psg`)
- Import FamiTracker (`.ftm`) and 0CC-FamiTracker (`.0cc`) as a 2A03 chip, and Dn-FamiTracker (`.dnm`) when the module is NES or NES plus Sunsoft 5B. A Sunsoft 5B module also adds an AY chip.
- Import E-Tracker SAA1099 modules (`.cop`, `.etc`, `.saa`, `.sng`, `.m`) as an SAA chip
- Export WAV for any project, PT3 / PSG / TAYM / SNDH for AY chips, VGM for AY, NES, SAA, YM2203, and YM2413/OPLL (at most two of each), NSF when the project has at most one AY chip and one NES chip (SAA, YM2203, and YM2413 chips are not included in NSF), and a ZX Spectrum 128K TAP for AY and YM2203 chips
- A TAP is one tape. The PSG player plays one AY chip, or two together as TurboSound. AYMax plays one AY chip from the TAYM stream. The TurboSound FM player plays one or two YM2203 chips. All restart at the order-list loop point
- AY timer effects are rendered in WAV and written into TAYM, VGM, and an AYMax TAP. PSG, SNDH, and a PSG or TurboSound FM TAP stay one register frame per interrupt
- Several AY chips export as a ZIP of PSG or TAYM files
- Command-line export: `pnpm btp-to-wav`, `pnpm btp-to-psg`, `pnpm btp-to-taym`

### Workflow

- Undo/redo with labeled history
- Lua user scripts for batch edits on selections
- Automatic project backup with recovery on reload
- Custom themes and appearance settings

## Minimum Specs

The reference machine for the lowest supported specs is a **ThinkPad X220** with an Intel Core i5-2520M (2.50 GHz) and 8 GB of RAM. Bitphase is guaranteed to run smoothly on it.

## Prerequisites

- **Node.js** (v18 or higher; v20 recommended)
- **pnpm** (v10.11.0 or higher)
- **Emscripten SDK** - required for building WebAssembly modules (AY, NES, SAA, YM2203, and YM2413/OPLL)
- **Git submodules** - the Ayumi emulator lives in `external/ayumi`. NES APU sources ship in `external/nsfplug`. SAA1099 sources ship in `external/saasound`. YM2203 and YM2413/OPLL sources ship in `external/ymfm`

### Installing Emscripten

1. Download and install Emscripten from [emscripten.org](https://emscripten.org/docs/getting_started/downloads.html)
2. Set the `EMSDK` environment variable to point to your Emscripten installation
3. Ensure `emcc` is available in your PATH

## Getting Started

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

## Available Scripts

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

## Desktop development and releases

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and
Emscripten, then run `pnpm install --frozen-lockfile` and `pnpm desktop:dev`.
`pnpm desktop:build --bundles app,dmg` bundles for macOS and
`pnpm desktop:build --bundles nsis` bundles for Windows.
`pnpm desktop:build:appimage` bundles for Linux and needs the GStreamer base,
good, bad, libav and ALSA plugin packages. It bundles only the audio plugins that
Bitphase uses, because the app scans every bundled plugin at launch. These local builds
use the bundled frontend, the bundled docs, and native MIDI. The release build supplies the update
feed and verification key.

The [desktop release workflow](.github/workflows/desktop-release.yml) uses
`desktop-vMAJOR.MINOR.PATCH` tags to build Apple Silicon, Intel macOS, Windows
ARM64, and Windows x64 installers, and a Linux x64 AppImage. It uploads
installers, signed updater bundles, and `latest.json` directly to a draft GitHub
Release, then publishes the release once all five updater targets are present.
The repo hosting the feed must be public for unauthenticated downloads. Keep the
latest GitHub Release pointed at a desktop version so the app can find
`latest.json`.

Configure the repository settings before pushing the first desktop tag.

- Generate a Tauri update signing key with `pnpm exec tauri signer generate -w <path-outside-repo>`.
  Store the public key contents as the `TAURI_SIGNING_PUBLIC_KEY` repository
  variable and the private key contents as the `TAURI_SIGNING_PRIVATE_KEY`
  secret. Add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key has a password.
  Keep a secure backup of the private key for future updates.
- Apple credentials are optional. With all five Apple secrets absent, macOS
  builds use ad-hoc signing and users may see a Gatekeeper warning on first launch.
  Developer ID signing and notarization require `APPLE_CERTIFICATE` (the
  base64-encoded Developer ID Application .p12), `APPLE_CERTIFICATE_PASSWORD`,
  `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password), and `APPLE_TEAM_ID`
  in the repository settings.

Test a release by installing the previous version and using
**Help → Check for Updates…** to download and install the new one. On macOS,
verify MIDI note entry in the installed app using a device selected in
**Settings → Keyboard**.

## Project Structure

```
bitphase/
├── cli/                     # Command-line tools (btp-to-wav, BTP loading)
├── docs/                    # User docs (VitePress) and format specs
├── external/
│   ├── ayumi/               # AY-8910 emulator C source (git submodule)
│   ├── chip_output_resampler/  # Output resampler shared by the emulators
│   ├── nsfplug/             # NES APU C sources compiled to WASM
│   ├── saasound/            # SAA1099 emulator C++ sources compiled to WASM
│   └── ymfm/                # YM2203 and YM2413 emulator C++ sources compiled to WASM
├── public/                  # Static assets and runtime audio code
│   ├── audio/               # AudioWorklet processor
│   ├── ay/                  # AY runtime and ayumi.wasm
│   ├── nes/                 # 2A03 runtime and nes_apu.wasm
│   ├── opll/                # YM2413/OPLL runtime
│   ├── opn/                 # YM2203 FM runtime
│   ├── saa/                 # SAA1099 runtime and saasound.wasm
│   ├── tracker/             # Shared tracker playback pipeline
│   ├── ymfm/                # Shared FM runtime and ymfm.wasm
│   ├── fonts/
│   └── worklet/
├── src/
│   ├── app.css              # Global styles
│   ├── main.ts              # App entry point
│   ├── App.svelte           # Root component
│   ├── demo/                # Bundled demo songs (.btp)
│   ├── presets/             # Built-in instrument preset JSON files
│   └── lib/
│       ├── chips/           # Chip implementations and registry
│       │   ├── ay/          # AY-8910 (schema, adapter, renderer, processor)
│       │   ├── nes/         # 2A03 (schema, adapter, renderer, processor)
│       │   ├── opll/        # YM2413/OPLL
│       │   ├── opn/         # YM2203 FM
│       │   ├── ym2203/      # YM2203, made of the FM and the SSG
│       │   ├── composite/   # Chips made of other chips
│       │   ├── saa/         # SAA1099
│       │   ├── ymfm/        # Shared FM schema, adapter, editor parts, and export
│       │   └── base/        # Shared chip interfaces
│       ├── components/      # Svelte UI components
│       │   ├── AppLayout/
│       │   ├── Menu/
│       │   ├── Song/        # Pattern editor and chip view
│       │   ├── Instruments/
│       │   ├── Modal/
│       │   ├── Settings/
│       │   ├── Tables/
│       │   ├── Theme/
│       │   ├── History/
│       │   ├── Details/
│       │   ├── Audio/
│       │   └── ...          # Shared UI primitives (Button, Input, etc.)
│       ├── config/          # Menu, keybindings, settings, themes, export formats
│       ├── models/          # Domain models (project, song, history, virtual channels)
│       │   ├── pt3/         # PT3 tuning tables
│       │   └── song/        # Song model utilities
│       ├── presets/         # Preset loading utilities
│       ├── services/        # Business logic
│       │   ├── app/         # Menu actions and app context
│       │   ├── audio/       # Playback and AudioWorklet bridge
│       │   ├── backup/      # Autobackup
│       │   ├── file/        # Import/export (BTP, PT3, VT2, TAYM, PSG, FTM, DNM, E-Tracker, WAV, VGM, SNDH, TAP)
│       │   ├── history/     # Undo/redo diff tracking
│       │   ├── midi/        # MIDI input
│       │   ├── modal/
│       │   ├── pattern/     # Pattern editing, navigation, clipboard
│       │   │   └── editing/ # Field-based editing strategies
│       │   ├── piano-roll/  # Piano roll notes, lanes, and editing
│       │   ├── project/     # Project management and migration
│       │   ├── theme/
│       │   └── user-scripts/  # Lua user scripts
│       ├── stores/          # Reactive state (Svelte 5 runes, .svelte.ts)
│       ├── types/
│       ├── ui-rendering/    # Canvas renderers (pattern editor, order list, piano roll)
│       └── utils/
├── src-tauri/               # Desktop app (Tauri)
└── tests/                   # Tests mirroring src/ structure
    ├── fixtures/
    ├── lib/
    ├── public/              # Tests for public/ runtime scripts
    └── psg/
```

## AI assistance disclaimer

Bitphase is NOT vibe coded. I (Pator) use AI tools as a coding assistant. I design the features, review the changes, and understand all the code that ships. Hand crafted code is still there.

## License

Bitphase is [MIT licensed](LICENSE). Third-party software distributed with the app is listed in [`public/THIRD_PARTY_NOTICES.txt`](public/THIRD_PARTY_NOTICES.txt). The running app links to that file from About.

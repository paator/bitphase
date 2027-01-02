# Building from source

To use Bitphase without building it, [open the tracker](https://bitphase.app/). To run a local copy, follow the steps below.

## Prerequisites

- **Node.js** (v18 or higher; v20 recommended)
- **pnpm** (v10.11.0 or higher)
- **Emscripten SDK** - required for building WebAssembly modules (AY, NES, SAA, YM2203, and YM2413/OPLL)
- **Git submodules** - the Ayumi emulator lives in `external/ayumi`. NES APU sources ship in `external/nsfplug`. SAA1099 sources ship in `external/saasound`. YM2203 and YM2413/OPLL sources ship in `external/ymfm`

## Installing Emscripten

1. Download and install Emscripten from [emscripten.org](https://emscripten.org/docs/getting_started/downloads.html)
2. Set the `EMSDK` environment variable to point to your Emscripten installation
3. Ensure `emcc` is available in your PATH

## Run locally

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

## Command-line export

From the repository root, install the dependencies and run `pnpm build:wasm` first. The commands below use a project named `song.btp`. Choose fresh output names to avoid overwriting a previous render.

```sh
pnpm btp-to-wav song.btp mix.wav
pnpm btp-to-psg song.btp registers
pnpm btp-to-taym song.btp timers
```

WAV takes a **filename**. PSG and TAYM take a **base path**. One AY produces `registers.psg` and `timers.taym`. With several AY chips the CLI writes individual files such as `registers_ay1.psg` and `registers_ay2.psg`. Omit the output argument to use the input name with the new extension.

- `pnpm btp-to-wav song.btp raw.wav --no-dc` bypasses Ayumi’s DC-blocking filter.
- `pnpm btp-to-taym song.btp timers --hz` writes absolute timer rates in 16.16 Hz instead of AY chip periods.

To render a directory of projects in Bash or Zsh, run this from the repository root with the projects in `songs/`. It stops on the first failed render.

```sh
mkdir -p renders
for file in songs/*.btp; do
  name=$(basename "$file" .btp)
  pnpm btp-to-wav "$file" "renders/$name.wav" || break
done
```

## Documentation audio

The examples use local WAV files, so building the docs alone does not require Emscripten. After rebuilding the emulators, run `node docs/.vitepress/render-audio.mjs` to refresh the clips, then `pnpm docs:dev` to compare them.

# Import & export

Bitphase can open projects, import modules from other trackers, and export audio or files for real hardware and emulators. What you see under **File → Export** depends on which chips are in the project - for example PSG and SNDH need an AY chip or the SSG part of a YM2203.

See [Choosing an export](./hardware.md) for what each format keeps.

## Projects (`.btp`)

| Action | Menu            |
| ------ | --------------- |
| Open   | **File → Open** |
| Save   | **File → Save** |

`.btp` is Bitphase's own project format: the full project serialized as JSON, then gzip-compressed. It keeps chips, patterns, order, instruments, tables, settings, and notes together.

To leave notes for people who listen to the track, click **Notes** in **Details**. Notes hold up to 512 characters. Only `.btp` files keep them. On a phone, the player shows them under the title.

In the browser, Save always downloads a file named from the project title (browsers do not overwrite a path on disk the way a desktop app would). The desktop app asks where to save each saved or exported file. There is no separate **Save As** in the menu.

Starting a new project, or opening, importing, or loading a demo over one, asks first when the current project has changes that are not saved to a file.

If Bitphase could not restore your last session and you started a new project instead, **File → Recover Previous Session** opens the backup it kept.

See [Saving and recovery](./recovery.md) for the startup options and local backup.

## Import modules

**File → Import Module** opens a picker for:

| Format                               | What it is                        |
| ------------------------------------ | --------------------------------- |
| `.pt3`                               | ProTracker 3 AY modules           |
| `.vt2`                               | Vortex Tracker II AY modules      |
| `.taym`                              | Register-level timer-trick tracks |
| `.psg`                               | AY register dumps                 |
| `.ftm`                               | FamiTracker modules               |
| `.0cc`                               | 0CC-FamiTracker modules           |
| `.dnm`                               | Dn-FamiTracker modules            |
| `.cop`, `.etc`, `.saa`, `.sng`, `.m` | E-Tracker SAA1099 modules         |

`.pt3` and `.vt2` bring in classic AY tracker songs. E-Tracker files (`.cop`, `.etc`, `.saa`, `.sng`, `.m`) import as one SAA1099 chip.

### FamiTracker (`.ftm` / `.0cc` / `.dnm`)

`.ftm` and `.0cc` import as a 2A03 chip. `.dnm` imports when the module is NES, or NES plus Sunsoft 5B.

A Sunsoft 5B module (`.dnm`, or `.ftm` / `.0cc` with that expansion and eight channels) becomes two chips: the 2A03 channels, plus an AY chip for the 5B channels. The AY chip uses the Sunsoft 5B clock. Any other expansion is left out of a `.ftm` or `.0cc` import, and Bitphase reports that in the import notes. A `.dnm` file with a different expansion is rejected.

### TAYM

[TAYM](https://github.com/ruguevara/taym) is a register-level interchange format: a frame-by-frame register dump plus a description of the timers that rewrite registers between frames (the trick behind SID voices, sync-buzzer, and digi-drums on Atari ST).

## Side data (`.json`)

Instruments, tables, and themes can be saved or loaded as `.json` from their own panels - not from the File menu.
User scripts have their own JSON export/import in the scripts UI.

## Export overview

Open **File → Export** and pick a format. Availability:

| Format         | When it appears                                                               |
| -------------- | ----------------------------------------------------------------------------- |
| **WAV**        | Always                                                                        |
| **PT3**        | One to three AY chips                                                         |
| **PSG**        | Exactly one AY chip                                                           |
| **TAYM**       | Exactly one AY chip                                                           |
| **SNDH**       | Exactly one AY chip                                                           |
| **PSG (ZIP)**  | More than one AY chip                                                         |
| **TAYM (ZIP)** | More than one AY chip                                                         |
| **VGM**        | AY, NES, SAA, YM2203, and/or YM2413/OPLL, at most 2 of each type (one `.vgm`) |
| **NSF**        | Only AY and NES chips, at most one of each                                    |
| **TAP**        | At least one AY or YM2203 chip                                                |

A NES-only project exports **WAV**, **VGM**, and **NSF**. PSG, TAYM, and SNDH are AY paths. An AY-only project can also export **NSF** (as Sunsoft 5B).

A YM2203 exports as **WAV**, **VGM**, and **TAP**. PSG, TAYM, and SNDH have no FM, so their menu entries say **(without FM)** and write only the SSG, which counts as an AY chip. PT3 and NSF are not available in a project with a YM2203.

### WAV

Opens **WAV Export Settings**, then renders the song to audio.

| Option       | Choices                                        | Default                                    |
| ------------ | ---------------------------------------------- | ------------------------------------------ |
| Sample rate  | 22050 / 44100 / 48000 / 96000 Hz               | 44100                                      |
| Bit depth    | 16-bit PCM / 24-bit PCM / 32-bit float         | 16-bit PCM                                 |
| Loop repeats | Extra passes after the first play (0-9)        | 0 (play once)                              |
| Channels     | One mixed file, or a separate file per channel | Mixed                                      |
| Stereo       | On for a stereo file, off for mono             | On                                         |
| Metadata     | Title, artist, album, year, comment            | Title and artist from the project when set |

**Separate channels** packs the WAVs into a ZIP (handy for oscilloscope or DAW stems).

From the command line you can also run `pnpm btp-to-wav` on a `.btp` file (see [command-line export](./building.md#command-line-export)).

### PT3

**File → Export → PT3** writes a ProTracker 3.7 module: one three-channel module for one AY chip, or a TurboSound file with six or nine channels for two or three. Three-AY files use the Vortex Tracker II `03TS` layout, which not every player supports.

Turn on **PT3 compatibility mode** in **AY Module Settings** first. The mode limits the project to what a PT3 file can hold and plays it by the ProTracker 3.7 rules. Before it changes anything, a window lists what will change, and Bitphase rewrites the patterns to keep the sound as close as possible. Save a copy first, because turning the mode off does not bring back the exact original.

Export reports anything that still does not fit, such as a custom tuning table, or a module larger than 64 KiB.

#### What PT3 mode allows

| Item                       | In PT3 mode                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| Chips                      | One to three AY chips                                                                       |
| Instruments                | 31 for each AY (`1`-`V`), up to 64 steps. No envelope shapes, samples, or timer effects     |
| Ornaments (tables)         | 15 for each AY (`1`-`F`), not additive                                                      |
| Patterns                   | 85 for each AY                                                                              |
| Title and author           | 32 characters each                                                                          |
| Effects                    | One per channel on a row, and none that read from a table                                   |
| Effects not available      | Vibrato, arpeggio, volume slide, detune, note delay, auto-envelope, song end                |
| Effect positions           | `4.XY` up to `3F`, `5.XY` up to `FE`                                                        |
| Other things not available | Virtual channels, ST mixing, BPM tempo, custom tuning, release notes, `0-0` and `H-H` notes |

The mode cannot turn on when the effects of a row do not fit in one column per channel. Extra speed commands and envelope slides move to a free channel on the same row by themselves.

#### Columns in PT3 mode

- **Noise** - an empty cell (`..`) means `00`. With the mode off it keeps the previous value. If a pattern is used in several places and starts with an empty noise cell, turning the mode on uses the value it most often starts with.
- **Instrument** - a number works only on a row that also has a note or `OFF`. On other rows it does nothing, and export leaves it out.
- **Table** - there is no `0`. An empty cell (`.`) turns the table off when the row has an envelope shape (`1`-`F`) in the same channel, and keeps the current table when it does not. To turn a table off without an envelope, enter shape `F`. If a table stops while the channel's envelope is running, turning the mode on repeats that envelope on the same row.

#### Effects in PT3 mode

| Effect         | In PT3 mode       | Otherwise                               |
| -------------- | ----------------- | --------------------------------------- |
| Portamento     | `3XYZ`            | `PXYZ`                                  |
| Speed          | `B.XY`            | `S.XY`                                  |
| Envelope slide | `9XYZ` and `AXYZ` | `1XYZ` and `2XYZ` in the **Efx** column |

- Enter envelope slides in a channel effect column. `X` is the step length and `YZ` is the step size. An envelope shape in a channel further right on the same row restarts the envelope and cancels the slide, so put the slide in that channel or to its right.
- With [step length](./effects.md#step-length) `0`, an envelope slide does not move, and a tone slide moves one step. If the song used the **Bitphase** commands delay style, turning the mode on changes step length `0` to `1` in its slides, so they sound the same.

#### TurboSound projects

With two or three AY chips, each AY has its own title, author, pattern order, pattern lengths, loop point, speed, instruments, and ornaments. Turning the mode on gives every AY a copy of the shared ones.

- The **AY 1**, **AY 2**, and **AY 3** buttons at the top of the Instruments and Ornaments panels show whose set you are editing, and switch between them.
- Set the title, author, and speed of each AY in **Details**. An AY without a name uses the title and author of AY 1.
- The order panel shows all orders side by side. Click a column or its label to choose the order you edit. The buttons on the right change that order.
- When you move to another position or row, or start playback, the other AYs go to the same moment of the song, whatever their speeds and pattern lengths. If an AY's song has already ended by then, it shows where its loop would be.
- A speed command changes only the AY it is on.
- Removing an AY also removes its patterns, instruments, and ornaments.
- Turning the mode off joins the orders and the instrument and ornament sets, and renumbers where needed.

Projects saved with the older shared numbering are converted when you open them.

#### Importing PT3 and VT2

- TurboSound `.pt3` files import as two or three AY chips. Bitphase reads the usual form with a separate module for each AY, and the older ProTracker 3.6 and 3.7 form with both AYs in one module. In the older form both AYs share speed changes, and each AY gets its own copy of the instruments and tables. Export always writes the usual form.
- Commands in older `.pt3` and `.vt2` files are corrected, so they play by the 3.7 rules. Before 3.7, a tone slide with step length `0` did not move. Before 3.6, `3XYZ` without a note did nothing. One difference remains: before 3.6, `3XYZ` dropped a tone slide that was still running.

#### Playing the file elsewhere

- PT3 stores the speed, the tuning table number, and the song data. Set the AY clock, interrupt rate, and stereo layout in the player.
- Vortex Tracker II opens the **Natural** tuning table, but ZX Spectrum players only have the first four tables and play such a file with **ProTracker 3.3** tuning.
- PT3 stores one byte per character, so export writes letters such as `ł` or `ś` as plain `l` and `s`, and `?` for characters without a plain form. The project keeps your spelling.

### PSG

AY register dump for hardware players and emulators. One interrupt frame after another; no options dialog beyond a progress indicator.

- **One AY chip** → `{project}.psg`
- **Several AY chips** → **PSG (ZIP)** with one `.psg` per AY chip (`..._ay1.psg`, `..._ay2.psg`, ...)

### TAYM export

Same register-level format as the [TAYM import](#taym). Timer effects are included.

- **One AY chip** → `{project}.taym`
- **Several AY chips** → **TAYM (ZIP)** with one `.taym` per AY chip

From the command line you can also run `pnpm btp-to-taym` on a `.btp` file (see [command-line export](./building.md#command-line-export)).

### SNDH

Available for a **single** AY chip. Used for Atari ST hardware playback. Bitphase builds an SNDH file from a PSG dump plus a fixed header (including a 50 Hz timer tag).

### VGM

One file for [VGM](https://vgmrips.net/wiki/VGM_Specification) players. The project can mix AY, NES, SAA1099, YM2203, and YM2413/OPLL, up to two of each chip. The FM and the SSG of a YM2203 go into the file as one chip, and an AY chip beside it stays a separate AY. Two SAA chips or two YM2413 chips in one file need the same chip clock. NES APU writes and DPCM samples are included. AY timer effects are written into the file.

### NSF

One `.nsf` for NSF players. The project may contain only AY and NES chips, and at most one of each.

| Project                      | What the file contains                                        |
| ---------------------------- | ------------------------------------------------------------- |
| One NES chip                 | 2A03. PAL is set when the chip system is PAL                  |
| One AY chip                  | Sunsoft 5B. PAL is set when the interrupt rate is under 55 Hz |
| One NES chip and one AY chip | 2A03 plus Sunsoft 5B. PAL follows the NES chip                |

AY periods in a Sunsoft 5B file are retuned to half the NTSC or PAL CPU clock. A Dendy chip uses the NTSC clock. Title and artist come from the project. The order-list loop marker is written into the file. A song that plays through to the end halts.

### TAP

Opens **TAP Builder** and writes one ZX Spectrum 128K `.tap`. The tape is a BASIC loader plus the player and the packed tune. Load it on a 128K machine with an AY-3-8912, or in an emulator. A song with a YM2203 needs a TurboSound FM card.

<img src="./images/tap.webp" alt="The TAP Builder window" width="400">

| Option             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Player**         | **AYMax** plays one AY chip from the TAYM stream, including one timer effect at a time (SID voice, sync-buzzer, digi-drums, wavetables). **PSG** packs the 50 Hz register dump with the [psgpacker](https://github.com/jounikor/psgpacker) player. One AY chip, or two chips together as TurboSound. Timer rewrites between frames are not in that tape. **TurboSound FM** is offered when the song has a YM2203. It plays one or two of them, FM and SSG, with extended channel 3 and CSM. It is one register frame per interrupt, like PSG, and leaves out other chips. |
| **Border**         | Spectrum border color `0`-`7`. AYMax can instead draw its animated noise border.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Level meters**   | TurboSound FM only. Twelve bars in the bottom left corner of the screen, in the colors the screen has there: FM 1–3 and SSG A–C of the first YM2203, then of the second. An SSG channel on the hardware envelope shows an **E**.                                                                                                                                                                                                                                                                                                                                          |
| **Loop**           | On restarts at the order-list loop point. Off holds the last frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Loading screen** | Optional 6912-byte `.scr` (pixel data then attributes), shown while the tune plays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Screen message** | Without a loading screen, BASIC prints this text in the Spectrum font and it stays up while the tune plays. Up to 192 characters, 32 on a line.                                                                                                                                                                                                                                                                                                                                                                                                                           |

A song whose interrupt rate is not 50 Hz still exports. The Spectrum plays the tape on its 50 Hz interrupt, so the tempo follows the machine.

AYMax is the [aymax-player](https://github.com/ruguevara/aymax-player) engine. The packed track has to fit the 128K bank map (32KB of packed music, 32KB of samples and wavetables).

TurboSound FM is the [moe-bius](https://codigo.otomatalabs.net/otomatalabs/moe-bius) player. The card runs at 3.5 MHz, so a song set to another clock plays at a different pitch. The packed song has to fit about 109KB, and a channel that reaches the end of a 16KB memory page continues in the next one. Bitphase says so when a song does not fit.

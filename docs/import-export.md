# Import & export

Bitphase can open projects, import classic AY modules, and export audio or hardware-oriented dumps. What you see under **File → Export** depends on which chips are in the project - for example PSG / SNDH only appear for AY songs.

## Projects (`.btp`)

| Action | Menu            |
| ------ | --------------- |
| Open   | **File → Open** |
| Save   | **File → Save** |

`.btp` is Bitphase's own project format: the full project serialized as JSON, then gzip-compressed. It keeps songs, patterns, order, instruments, tables, settings, and notes together.

To leave notes for people who listen to the track, click **Notes** in **Details**. Notes hold up to 512 characters. Only `.btp` files keep them. On a phone, the player shows them under the title.

In the browser, Save always downloads a file named from the project title (browsers do not overwrite a path on disk the way a desktop app would). The desktop app asks where to save each saved or exported file. There is no separate **Save As** in the menu.

Starting a new project, or opening, importing, or loading a demo over one, asks first when the current project has changes that are not saved to a file.

If Bitphase could not restore your last session and you started a new project instead, **File → Recover Previous Session** opens the backup it kept.

## Import modules

**File → Import Module** opens a picker for:

| Format                               | What it is                        |
| ------------------------------------ | --------------------------------- |
| `.pt3`                               | ProTracker 3.4 AY modules         |
| `.vt2`                               | Vortex Tracker 2 AY modules       |
| `.taym`                              | Register-level timer-trick tracks |
| `.psg`                               | AY register dumps                 |
| `.ftm`                               | FamiTracker modules               |
| `.0cc`                               | 0CC-FamiTracker modules           |
| `.dnm`                               | Dn-FamiTracker modules            |
| `.cop`, `.etc`, `.saa`, `.sng`, `.m` | E-Tracker SAA1099 modules         |

`.pt3` and `.vt2` bring in classic AY tracker songs. E-Tracker files (`.cop`, `.etc`, `.saa`, `.sng`, `.m`) import as one SAA1099 song.

### FamiTracker (`.ftm` / `.0cc` / `.dnm`)

`.ftm` and `.0cc` import as a 2A03 song. `.dnm` imports when the module is NES, or NES plus Sunsoft 5B.

A Sunsoft 5B module (`.dnm`, or `.ftm` / `.0cc` with that expansion and eight channels) becomes two songs: the 2A03 channels, plus an AY song for the 5B channels. The AY song uses the Sunsoft 5B clock. Any other expansion is left out of a `.ftm` or `.0cc` import, and Bitphase reports that in the import notes. A `.dnm` file with a different expansion is rejected.

### TAYM

[TAYM](https://github.com/ruguevara/taym) is a register-level interchange format: a frame-by-frame register dump plus a description of the timers that rewrite registers between frames (the trick behind SID voices, sync-buzzer, and digi-drums on Atari ST).

## Side data (`.json`)

Instruments, tables, and themes can be saved or loaded as `.json` from their own panels - not from the File menu.
User scripts have their own JSON export/import in the scripts UI.

## Export overview

Open **File → Export** and pick a format. Availability:

| Format         | When it appears                                    |
| -------------- | -------------------------------------------------- |
| **WAV**        | Always                                             |
| **PT3**        | One to three AY songs                              |
| **PSG**        | Exactly one AY song                                |
| **TAYM**       | Exactly one AY song                                |
| **SNDH**       | Exactly one AY song                                |
| **PSG (ZIP)**  | More than one AY song                              |
| **TAYM (ZIP)** | More than one AY song                              |
| **VGM**        | AY, NES, SAA, and/or YM2413 (MSX-MUSIC/FM-PAC, WIP), at most 2 of each type (one `.vgm`) |
| **NSF**        | Only AY and NES songs, at most one of each         |
| **TAP**        | At least one AY song                               |

A NES-only project exports **WAV**, **VGM**, and **NSF**. PSG, TAYM, and SNDH are AY paths. An AY-only project can also export **NSF** (as Sunsoft 5B).

### WAV

Opens **WAV Export Settings**, then renders the song (or songs) to audio.

| Option       | Choices                                         | Default                                    |
| ------------ | ----------------------------------------------- | ------------------------------------------ |
| Sample rate  | 22050 / 44100 / 48000 / 96000 Hz                | 44100                                      |
| Bit depth    | 16-bit PCM / 24-bit PCM / 32-bit float          | 16-bit PCM                                 |
| Loop repeats | Extra passes after the first play (0-9)         | 0 (play once)                              |
| Channels     | Mixed stereo file, or separate file per channel | Mixed                                      |
| Metadata     | Title, artist, album, year, comment             | Title and artist from the project when set |

**Separate channels** packs the WAVs into a ZIP (handy for oscilloscope or DAW stems).

From the command line you can also run `pnpm btp-to-wav` on a `.btp` file (see the project README).

### PT3

**File → Export → PT3** downloads a ProTracker 3.7 module for one three-channel AY song, a six-channel TurboSound module for two AY songs, or a nine-channel module for three AY songs. TurboSound export keeps the pattern order, pattern lengths, loop point, and speed of each AY, and keeps the instrument and ornament numbers of each AY. Turn on **PT3 compatibility mode** in **AY Module Settings** first. Export reports incompatible settings and content, such as a custom tuning table, samples longer than 64 ticks, or an encoded module larger than 64 KiB.

PT3 compatibility mode has one effect column per channel. When you turn the mode on, extra speed commands and envelope slides move to a free channel on the same row. Bitphase does not turn the mode on if a row's effects do not fit.

An empty noise cell (`..`) means noise `00` in PT3 compatibility mode, and "keep the previous value" when the mode is off. Bitphase rewrites the noise cells when you change the mode so the noise stays the same. If a pattern is used in several places and starts with an empty noise cell, turning the mode on uses the value it most often starts with.

TurboSound `.pt3` files import as two or three AY songs. Bitphase reads the usual form with a separate module for each AY, and the older ProTracker 3.6 and 3.7 form with both AYs in one module. In the older form both AYs share speed changes, and each AY gets its own copy of the instruments and tables. Export always writes the usual form. Three-AY files use the Vortex Tracker II `03TS` layout, which not every player supports. Each AY has its own 31 instruments (`1`-`V`) and 15 ornaments (`1`-`F`), as in Vortex Tracker II. In this mode the Tables panel is called **Ornaments**. The **AY 1**, **AY 2**, and **AY 3** buttons at the top of the Instruments and Ornaments panels show whose set you are editing, and switch between them. Projects saved with the older shared numbering are converted when you open them. Turning PT3 mode off joins the sets into one list and renumbers where needed.

Bitphase plays PT3 modules by the ProTracker 3.7 rules. Commands in older `.pt3` and `.vt2` files are corrected on import: before 3.7, a tone slide with [step length](/effects#step-length) `0` did not move, and before 3.6, `3XYZ` without a note did nothing. One difference remains: before 3.6, `3XYZ` dropped a tone slide that was still running.

In PT3 compatibility mode, an envelope slide with step length `0` does not move, and a tone slide with step length `0` moves one step. If the song used the **Bitphase** commands delay style, turning the mode on changes step length `0` to `1` in its slides, so they sound the same.

In PT3 compatibility mode, the table column has no `0`. An empty cell (`.`) turns the table off when the row has an envelope shape (`1`-`F`) in the same channel, and keeps the current table when it does not. To turn a table off without an envelope, enter shape `F`. Bitphase rewrites these cells when you change the mode. If a table stops while the channel's envelope is running, turning the mode on repeats that envelope on the same row.

In PT3 compatibility mode, enter envelope slides in a channel effect column as `9XYZ` or `AXYZ`. The first parameter digit (`X`) is the step length, and `YZ` is the step size. An envelope shape in a channel further right on the same row restarts the envelope and cancels the slide, so put the slide in that channel or to its right. Portamento uses `3XYZ`, and speed uses `B.YZ`.

In a TurboSound project with PT3 compatibility mode on, each AY has its own title, author, pattern order, pattern lengths, loop point, and initial speed. Set the title, author, and speed of each AY in **Details**. An AY you haven't named uses the title and author of AY 1. Each name holds up to 32 characters. PT3 stores one byte per character, so export writes letters such as `ł` or `ś` as plain `l` and `s`, and `?` for characters without a plain form. The project keeps your spelling. The order panel shows all of them side by side, and during playback each column follows its own AY. Click a column, or its **AY 1**, **AY 2**, or **AY 3** label, to choose the order you edit. The buttons on the right change that order. When you move to another position or row, the other AYs jump to the same moment of the song, whatever their speeds and pattern lengths. If an AY's song has already ended by then, it shows where its loop would be. A speed command changes only the AY it is on. When you start playback from one AY, the other AYs start at the same moment of the song. Turning the mode on copies the shared order to every AY. Removing an AY also removes its patterns, instruments, and ornaments, and the other AYs keep theirs. Turning it off joins the orders into one shared order.

PT3 instruments have at most 64 steps, so PT3 compatibility mode allows `4XY` positions up to `3F`, and `5XY` positions up to `FE`.

In PT3 compatibility mode, as in Vortex Tracker II, an instrument number works only on a row that also has a note or OFF. On a row without a note it does nothing, and export leaves it out.

PT3 has no `0-0` and `H-H` notes. Replace them before you turn on PT3 compatibility mode or export.

PT3 stores tracker speed, the tuning table index, and the song data. Vortex Tracker II opens the **Natural** tuning table, but ZX Spectrum players only have the first four tables and play such a file with **ProTracker 3.3** tuning. Set the AY clock, interrupt rate, and stereo layout in the player for your target machine.

### PSG

AY register dump for hardware players and emulators. One interrupt frame after another; no options dialog beyond a progress indicator.

- **One AY song** → `{project}.psg`
- **Several AY songs** → **PSG (ZIP)** with one `.psg` per AY chip (`..._ay1.psg`, `..._ay2.psg`, ...)

### TAYM export

Same register-level format as the [TAYM import](#taym). Timer effects are included.

- **One AY song** → `{project}.taym`
- **Several AY songs** → **TAYM (ZIP)** with one `.taym` per AY song

From the command line you can also run `pnpm btp-to-taym` on a `.btp` file (see the project README).

### SNDH

Available for a **single** AY song. Used for Atari ST hardware playback. Bitphase builds an SNDH file from a PSG dump plus a fixed header (including a 50 Hz timer tag).

### VGM

One file for [VGM](https://vgmrips.net/wiki/VGM_Specification) players. The project can mix AY, NES, SAA1099, and YM2413 (MSX-MUSIC/FM-PAC, work in progress), up to two songs of each chip. Two SAA songs or two YM2413 songs in one file need the same chip clock. NES APU writes and DPCM samples are included. AY timer effects are written into the file.

### NSF

One `.nsf` for NSF players. The project may contain only AY and NES songs, and at most one of each.

| Project                      | What the file contains                                        |
| ---------------------------- | ------------------------------------------------------------- |
| One NES song                 | 2A03. PAL is set when the song system is PAL                  |
| One AY song                  | Sunsoft 5B. PAL is set when the interrupt rate is under 55 Hz |
| One NES song and one AY song | 2A03 plus Sunsoft 5B. PAL follows the NES song                |

AY periods in a Sunsoft 5B file are retuned to half the NTSC or PAL CPU clock. A Dendy song uses the NTSC clock. Title and artist come from the project. The order-list loop marker is written into the file. A song that plays through to the end halts.

### TAP

Opens **TAP Builder** and writes one ZX Spectrum 128K `.tap`. The tape is a BASIC loader plus the player and the packed tune. Load it on a 128K machine with an AY-3-8912, or in an emulator.

| Option | What it does |
| ------ | ------------ |
| **Player** | **AYMax** plays one AY chip from the TAYM stream, including one timer effect at a time (SID voice, sync-buzzer, digi-drums, wavetables). **PSG** packs the 50 Hz register dump with the [psgpacker](https://github.com/jounikor/psgpacker) player. One AY chip, or two chips together as Turbosound. Timer rewrites between frames are not in that tape. |
| **Border** | Spectrum border colour 0–7. AYMax can instead draw its animated noise border. |
| **Loop** | On restarts at the order-list loop point. Off holds the last frame. |
| **Loading screen** | Optional 6912-byte `.scr` (pixel data then attributes), shown while the tune plays. With no screen file, a message is printed by BASIC in the Spectrum font and stays up while the tune plays. |

A song whose interrupt rate is not 50 Hz still exports. The Spectrum plays the tape on its 50 Hz interrupt, so the tempo follows the machine.

AYMax is the [aymax-player](https://github.com/ruguevara/aymax-player) engine. The packed track has to fit the 128K bank map (32KB of packed music, 32KB of samples and wavetables).

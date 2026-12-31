# Pattern editor

The pattern editor is where most of the music gets written. Think of it as a spreadsheet that plays from top to bottom: each **row** is one step, and each **channel** is a voice of the chip. Notes, instruments, tables, volumes, and effects all live here.

Which pattern you are looking at comes from the [order list](/order-list). Change the order slot, and the grid updates to that pattern.

In Bitphase a **song is per chip**, so the columns match that chip (AY, NES, SAA1099, YM2413 (MSX-MUSIC/FM-PAC, WIP), and so on). A project can hold several songs side by side - each one gets its own pattern editor.

The same patterns can also be edited on a pitch grid. That view is experimental; see [Piano roll](/piano-roll).

See also [Keyboard](/keyboard) for shortcuts and the piano layout, and [Effects](/effects) for the effect column.

![Pattern editor overview](/pattern-editor/1.png)

## Layout

Every row starts with a **row number**, then optional **global** columns (shared by the whole row), then one block per **channel**.

### AY-3-8910 / YM2149F

AY songs look close to Vortex Tracker / ProTracker 3: globals on the left, then channels A, B, and C.

<img src="/pattern-editor/2.png" alt="AY row columns labeled" style="max-width:320px;display:block;margin:auto;" />

**Global columns** (one set for the whole row):

| Label | Field           | What it is                                                                    |
| ----- | --------------- | ----------------------------------------------------------------------------- |
| Env   | Envelope period | How fast the hardware envelope runs (`0000`-`FFFF`). Empty shows as `....`    |
| Efx   | Envelope effect | Effects that target the envelope (same 4-character format as channel effects) |
| NO    | Noise           | Noise period (`00`-`1F`) - `..` means "use value that was set previously"     |

**Per channel** (A, B, C), fields are packed tightly:

`note` - `instrument` + `envelope shape` + `table` + `volume` - `effect`

| Field          | Looks like                         | What it does                                     |
| -------------- | ---------------------------------- | ------------------------------------------------ |
| Note           | `C-4`, `C#4`, ... or `---` / `OFF` | Pitch to play. `OFF` stops the note              |
| Instrument     | `01`-`ZZ`, or `..`                 | Which instrument voice to use (base-36 id)       |
| Envelope shape | `1`-`F`, or `.`                    | Sets hardware envelope shape                     |
| Table          | `0`-`9` / `A`-`Z`, or `.`          | Ornament / arpeggio table (quick pitch patterns) |
| Volume         | `0`-`F`, or `.`                    | Channel volume. `0` = mute, `.` = keep previous  |
| Effect         | 4 chars, or `....`                 | Pattern effect - see [Effects](/effects)         |

In [PT3 compatibility mode](/import-export#pt3), the **Efx** column is hidden, each channel has one effect column, and an empty **NO** cell (`..`) means `00`, and an empty **Env** cell (`....`) means `0000`. Zeros you type there show as empty cells, as in Vortex Tracker. The text at the bottom of the screen describes the PT3 meaning of the column under the cursor.

::: tip Empty cells
Empty cells use dots (`---`, `..`, `.`, `....`) instead of blank space. That makes it easy to see what is set and what is not.
:::

### NES (2A03 / 2A07)

Channels are **Pulse 1**, **Pulse 2**, **Triangle**, **Noise**, and **DPCM**. The song system (NTSC, PAL, or Dendy), interrupt rate, and A4 tuning live in the song fields.

Each channel is:

`note` - `instrument` + `table` + `volume` - `effect`

### SAA1099

Six channels, **A** through **F**, split into two groups of three. Each group has its own noise and envelope columns, placed between the channel blocks:

| Label | Where     | What it is                                      |
| ----- | --------- | ----------------------------------------------- |
| N     | before A  | Noise for channels A–C (one hex digit)          |
| E     | before C  | Envelope shape for channel C (two hex digits)   |
| N     | before D  | Noise for channels D–F                          |
| E     | before F  | Envelope shape for channel F                    |

Each channel is:

`note` - `instrument` + `table` + `left` + `right` - `effect`

| Field      | Looks like         | What it does                                              |
| ---------- | ------------------ | --------------------------------------------------------- |
| Note       | `C-4`, or `---` / `OFF` | Pitch. `OFF` stops the note                          |
| Instrument | `01`-`ZZ`, or `..` | Instrument id                                             |
| Table      | `0`-`Z`, or `.`    | Ornament / arpeggio table                                 |
| Left       | `0`-`F`, or `.`    | Left volume. `.` keeps the previous level                 |
| Right      | `0`-`F`, or `.`    | Right volume                                              |
| Envelope   | `00`-`83`, or `..` | Two hex digits. `00` is off. `..` leaves the current mode. The first digit is the waveform: `1` hold, `2`–`3` decay, `4`–`5` attack, `6`–`7` triangle, `8` on but silent. The first of each pair plays once and the second repeats. The second digit starts at `0` for 16 steps: add `1` to flip the right channel, add `2` for 8 steps |
| Effect     | 4 chars, or `....` | Pattern effect - see [SAA1099 effects](/effects#saa1099) |

Song fields for an SAA song are the chip clock (**SAM Coupé** at 8 MHz, or **CMS / Game Blaster** at 7.159 MHz), the interrupt rate (50 Hz or 60 Hz), and A4 tuning.

### YM2413 (MSX-MUSIC/FM-PAC)

Work in progress. The **Channels** setting in the Details tab picks one of two layouts:

| Channels       | Columns                                                                 |
| -------------- | ----------------------------------------------------------------------- |
| 9 FM           | **FM 1** through **FM 9**                                               |
| 6 FM + 5 drums | **FM 1** through **FM 6**, then **Bass drum**, **Snare**, **Tom**, **Cymbal**, and **Hi-hat** |

To switch between them inside a song, pick **6 FM + 5 drums** and use [`E4`](/effects#e4-drum-mode). Changing the setting keeps the notes of FM 1 to FM 6. When anything on the other channels would be lost, Bitphase asks first, and undo brings them back.

Each channel is:

`note` - `instrument` + `table` + `volume` - `effect`

`OFF` lets the note ring out with the release of its patch. Each volume step is 3 dB.

A drum plays when its channel has a note. The sound of each drum is built into the chip. By default the note does not change its pitch, and **Drums follow the note** in the instrument turns that on. The snare and the hi-hat share one pitch, and so do the tom and the cymbal.

With 9 FM channels, an instrument with the **Drums** patch plays the same drums on FM 7, FM 8, and FM 9. The note picks the drum in any octave: `C` bass drum, `C#` snare, `D` tom, `D#` cymbal, and `E` to `B` hi-hat. The three channels can play drums together, and each note sets the level and pitch of its own drum only.

The chip makes its drums out of FM 7 to FM 9, so a drum cuts the notes on those channels. The drums stay on until another instrument plays a note on FM 7, FM 8, or FM 9, which cuts the drums that still ring. When both start on the same row, the channel further right wins. FM 1 to FM 6 play on undisturbed.

On FM 1 to FM 6 the **Drums** patch plays no drums. As in Furnace, the note sounds with the custom voice that the chip holds at that moment, or not at all when no custom instrument has played yet.

Notes go from octave -5 to 8. Negative octaves are written in lowercase with `_` or `+`: `c_1` is C and `c+1` is C# of octave -1. The lowest notes are meant for patches with a high **Multi**. The deeper they go, the coarser the chip's own pitch steps get, and from octave -4 down some neighbouring notes sound the same.

Song fields for a YM2413 song are the channel layout, the chip clock, the interrupt rate, and A4 tuning.

### Lowest and highest notes

`0-0` plays the lowest pitch the chip can make, and `H-H` the highest. These are the real limits of the chip, even where you can no longer hear the note:

| Chip         | `0-0`                             | `H-H`                                   |
| ------------ | --------------------------------- | --------------------------------------- |
| AY           | Tone period `FFF`                 | Tone period `1`, about 111 kHz          |
| NES pulse    | Timer `7FF`, about 55 Hz on NTSC  | Timer `8`, 12 kHz. Below it is silent   |
| NES triangle | Timer `7FF`, about 27 Hz on NTSC  | Timer `0`, 56 kHz                       |
| NES noise    | Slowest noise                     | Fastest noise                           |
| SAA1099      | 31 Hz at 8 MHz                    | 7.8 kHz at 8 MHz                        |
| YM2413       | 0 Hz, the wave stands still       | About 6.2 kHz                           |

A note above hearing is still useful. On an AY, `H-H` on a channel that plays the envelope makes the envelope half as loud.

Slides, portamento, vibrato, detune, and the instrument's own pitch changes start from that pitch. Transpose leaves these notes alone.

For tables and arpeggio, `0-0` is one semitone below the chip's lowest note, and `H-H` is one semitone above its highest. On an AY, `0-0` with a table offset of `1` plays `C-1`, and with `13` it plays `C-2`. An offset that goes past `0-0` or `H-H` stays on it. Normal notes still stop at the chip's lowest and highest note.

On **DPCM** `0-0` and `H-H` themselves are silent, because each sample belongs to a normal note. YM2413 drums play them only with **Drums follow the note** on.

## Entering data

Put the cursor on a field, then type. The status bar at the bottom often hints what the current field expects.

- **Notes** - on a note field, play the computer keyboard like a piano (layout in [Keyboard](/keyboard)). Press `A` for **OFF** (note cut), `]` for `0-0`, or `'` for `H-H`. Delete or Backspace clears back to `---`.
- **Octave** - use the toolbar octave (1-8, or -5 to 8 when the project has a YM2413 song), or `*` / `/` while you work, so you are not stuck in one range. A note outside the octaves of a chip goes to the nearest octave it has: `c_5` becomes `C-1` on an AY.
- **Hex and symbols** - type `0`-`9` and `A`-`F` for hex fields, or `A`-`Z` for instrument and table ids. Empty digits show as `.`.
- **Effects** - Four characters. See [Effects](/effects).
- **Edit step** - toolbar **Step** (`0`-`255`). After you enter something, if step is greater than `0`, the cursor jumps down that many rows - handy for sparse rhythms. Set it to `0` to stay on the same row.
- **Auto-enter instrument** - optional in settings. When on, placing a note can also write the instrument you currently have selected, so you type less.

Hold `Mod` and click an instrument or table field to jump to that instrument or table in the side panels - useful when you want to tweak the sound you just used.

::: tip Step values
Step `1` feels like a classic tracker. Higher steps (for example `2` or `4`) are great for drums and off-beat stabs without filling every row by hand.
:::

## Navigation

| Action              | Default                         |
| ------------------- | ------------------------------- |
| Move cursor         | Arrow keys                      |
| Extend selection    | `Shift` + arrows                |
| Page up / down      | `PageUp` / `PageDown` (default 16 rows) |
| First / last row    | `Home` / `End`                  |
| First / last column | `Mod+Home` / `Mod+End`          |
| Next channel        | `` ` ``                         |

If you move past the top or bottom of the pattern, Bitphase will jump into the previous or next order entry when one exists - so you can keep editing through the song without hunting in the order list every time.

Page Up/Down distance and mouse-wheel speed are in **Settings → General**. Each wheel notch moves one row until you raise **Mouse wheel rows**.

Move past the left or right edge and the cursor continues on the previous or next chip, on the same row. `` ` `` walks channels across chips, and after the last channel of the last chip it wraps to the first channel of the first chip. Up, down, page up, and page down stay on the current chip.

Faded **ghost rows** from neighboring patterns may appear at the edges. They are only for context; you edit the solid rows of the current pattern.

## Selection and clipboard

Select a block of cells by dragging with the mouse, or hold `Shift` while you move with the keyboard. Most edits (copy, transpose, increment, clear) apply to the whole selection when you have one.

**Select all** (`Mod+A`) grows in stages while playback is stopped:

1. The full **column** under the cursor
2. The full **channel** (or all global fields if you are in Env / Efx / NO)
3. The **entire pattern**

Press it again to widen - no need to drag a huge rectangle by hand.

| Action      | Default                | Behavior                                                                             |
| ----------- | ---------------------- | ------------------------------------------------------------------------------------ |
| Copy        | `Mod+C`                | Copy the selection, or the current cell if nothing is selected                       |
| Cut         | `Mod+X`                | Copy, then clear                                                                     |
| Paste       | `Mod+V`                | Paste starting at the cursor                                                         |
| Magic paste | `Mod+Shift+V`          | Paste, but empty clipboard cells (`---`, `.`, `....`, ...) leave existing data alone |
| Clear       | `Delete` / `Backspace` | Reset selected cells                                                                 |
| Insert row  | `Mod+I`                | Insert an empty row at the cursor; rows below shift down (last row drops off)        |
| Remove row  | `Mod+R`                | Delete the cursor row; rows below shift up (empty row padded at the end)             |

::: tip Magic paste
Use magic paste when you want to layer data - for example paste some notes over other notes without wiping the data where the clipboard had empty cells.
:::

In AY, paste can also convert between a **note** and the **Env** period when those fields are involved, using the song's tuning table. That pairs well with envelope-as-note mode (below).

## Mute, solo, and virtual channels

- Click a **channel header** (A, B, C, ...) to mute or unmute that track.
- `F8` solos the channel under the cursor. Press again (or use unmute all) when you want the full mix back.
- Right-click a channel header or press and hold it on a touchscreen for **Play solo**, **Unmute all**, and virtual-channel options. Pause playback to add or remove a virtual channel or change its role. Virtual channels are unavailable in PT3 mode.

**Virtual channels** let several editor tracks share one hardware voice - for example `A1` and `A2` both feed hardware channel A. That is useful for dense writing without inventing extra chip channels. Add or remove them from the channel header menu. The leftmost virtual channel takes priority over what's playing - if silent, it enables virtual channels on the right.

## Editing tools

| Action                      | Default                   |
| --------------------------- | ------------------------- |
| Increment / decrement       | `=` / `-`                 |
| Transpose octave up / down  | `Shift++` / `Shift+-`     |
| Swap channel left / right   | `Mod+Alt+←` / `Mod+Alt+→` |
| Insert / remove pattern row | `Mod+I` / `Mod+R`         |
| Apply script...             | `Mod+Shift+S`             |
| Change instrument…          | `Mod+Shift+I`             |
| Undo / redo                 | `Mod+Z` / `Mod+Y`         |

**Increment / decrement** is selection-aware: if any notes are selected, only notes move; otherwise numeric fields change. For effects, Bitphase adjusts the parameter (or the table id when the effect uses `T`), not the effect letter or delay.

**Change instrument** asks which instrument to write across the selection. Pitched notes and rows that already have an instrument are updated. Empty rows, note-offs, and releases without an instrument stay as they are. With no selection, it changes the channel row under the cursor. Choose **None** to clear those instruments.

**Channel swap** is a quick way to try a line on another voice or fix a mix-up without retyping.

## AY helpers

### Auto envelope (toolbar)

When an AY song is active, the toolbar **Auto Env** control (or `Mod+E`) can fill the **Env** period for you. Pick a ratio such as `1:1`, `3:4`, or `1:2`, then enter a **note** and an **envelope shape** - Bitphase writes a matching Env value.

This works best with repeating shapes `8`, `A`, `C`, and `E`.

::: tip Auto Env vs effect EA
Toolbar Auto Env is an **editor helper** while you write. Pattern effect **EA** in the **Efx** column is a **runtime** auto-envelope during playback. They solve related problems in different places - see [Effects](/effects) for EA.
:::

### Envelope as note

`Mod+Shift+E` shows **Env** as a note name instead of four hex digits. You can then “play” the envelope period with the same piano keys you use for channel notes. Increment and octave transpose treat it like pitch while this mode is on.

## Pattern length

Patterns can be **1** to **256** rows long. New songs use the project's default length - change an individual pattern when a section needs more or less room.

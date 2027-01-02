<script setup>
import Listen from "./.vitepress/theme/Listen.vue"
</script>

# Chip settings

The **Details** tab holds the settings that are saved with the project: its name and speed, and the clock, tuning, and sound of each chip.

<img src="./images/details.webp" alt="The Details tab" width="460">

## Project info

| Field                      | What it does                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Title**, **Author**      | Shown in players, and used in the names of saved and exported files                                           |
| **Default Pattern Length** | Rows in a new pattern, `1` to `256`. New projects use 64                                                      |
| **Tempo**                  | Speed in BPM, up to `255`. `0` turns it off                                                                   |
| **Initial Speed**          | Ticks per row at the start, `1` to `255`. New projects use 3. [`S.XY`](./effects.md#s-speed) changes it later |

**Notes** opens a text that listeners can read, up to 512 characters. **Advanced module settings** holds the [commands delay style](./effects.md#step-length).

### How fast a song plays

Without a tempo, one row lasts as many ticks as the speed says. At 50 Hz and speed 6, a row takes 6/50 of a second.

![One row at speed 6 and at speed 3](./images/speed-ticks.svg)

With a **Tempo**, Bitphase stretches the rows to match the BPM, at any interrupt frequency. A beat is 24 divided by the speed, so it has four rows at speed 6 and eight at speed 3. At 50 Hz, a tempo of 125 plays as fast as no tempo.

## Shared by every chip

- All chips of one type use the same settings. The heading says how many there are.
- The **interrupt frequency** is shared by all chips of the project. It sets the number of ticks per second, so it changes how fast macros, tables, and effects move, and how fast the song plays.
- **A4** is the pitch everything is tuned to, 440 Hz by default. It goes from 220 to 880 Hz.

Pick the clock of the machine you write for. The clock sets which pitches the chip can play, and how far a slide moves.

## AY-3-8910/YM2149F

| Setting                      | Choices                                                                                                           | Default     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------- |
| **Chip Type**                | AY or YM. They have different volume curves                                                                       | AY          |
| **Chip Frequency**           | Sinclair QL 0.75, Sunsoft 5B 0.8949, Amstrad CPC 1, Pentagon 1.75, ZX Spectrum 1.7734, MSX 1.7897, Atari ST 2 MHz | ZX Spectrum |
| **Interrupt Frequency**      | 48.828, 50, or 60 Hz, or your own from 1 to 1000 Hz                                                               | 50 Hz       |
| **Stereo**                   | ABC, ACB, CAB, or Mono. The letters go from left to right                                                         | ABC         |
| **Tuning table**             | ProTracker 3.3, Sound Tracker, ASM or PSC, RealSound, Natural, or Custom                                          | ASM or PSC  |
| **PT3 compatibility mode**   | Limits the project to what a [PT3 file](./import-export.md#pt3) can hold                                          | Off         |
| **Envelope pitch dithering** | [Plays fractional envelope periods](#envelope-pitch-dithering)                                                    | Off         |
| **ST mixing**                | Mixes the three channels the way an Atari ST does. Sets YM, Mono, and 2 MHz                                       | Off         |

The first five tuning tables are the ones of ProTracker 3, for songs that should sound as they do on a Spectrum. **Custom** computes a table from the clock and **A4**, which is the most exact choice for other machines.

### Envelope pitch dithering

Turn on **Envelope pitch dithering** to play fractional envelope periods. All AY chips in the project share the switch. Each chip tracks its own rounding error.

A period of 10.25 plays as 10, 10, 10, 11 over four ticks. At 200 Hz, each tick lasts 5 ms. At lower interrupt rates you may hear the individual pitch changes.

<Listen title="Compare AY envelope periods" :clips="{ 'ay-rounded': 'Rounded to 10', 'ay-50': '10.25 at 50 Hz', 'ay-200': '10.25 at 200 Hz' }" />

Start with **Rounded to 10** to hear a steady pitch. At **50 Hz** the pitch dips every fourth tick, giving the note a slight flutter. At **200 Hz** the dips are shorter and closer together. All three clips use a rising and falling envelope (shape `E`) at the Amstrad CPC clock (1 MHz).

With dithering on, the envelope column gains one hex digit after the dot. Move the cursor to that digit in hex or note view and type `0`-`F`. The cursor skips the dot. Each step adds 1/16 to the whole period. For example, `000A.4` means 10.25 and `000A.C` means 10.75. Delete on the fractional digit clears just that part.

The editor shows the nearest sixteenth. More precise values stay in the project until you edit the period. Select or hover over the cell to see the decimal target and the share of ticks spent at each register value before effects. For a held note, a target of 10.25 uses 10 for 75% of ticks and 11 for 25%. A single row can be too short to match those percentages exactly.

Notes use the tuning table period divided by 16, so their fractional parts are multiples of 1/16. Auto-envelope ratios can produce other fractions.

Turning dithering off rounds the stored periods in every AY pattern to the nearest whole number, with a minimum of 1. Bitphase asks first. Turning it back on does not recover the fractions, but undo restores both the setting and the periods. PT3 compatibility mode also turns dithering off and hides the switch, because PT3 files hold whole periods.

## 2A03/2A07 (NES)

| Setting                 | Choices                                                                         | Default |
| ----------------------- | ------------------------------------------------------------------------------- | ------- |
| **System**              | NTSC, PAL, or Dendy. It sets the chip clock, and the pitch of noise and samples | NTSC    |
| **Interrupt Frequency** | 50 or 60 Hz                                                                     | 50 Hz   |
| **A4**                  | 220 to 880 Hz                                                                   | 440 Hz  |

## SAA1099

| Setting                 | Choices                                          | Default   |
| ----------------------- | ------------------------------------------------ | --------- |
| **Chip Frequency**      | SAM Coupé 8 MHz, or CMS / Game Blaster 7.159 MHz | SAM Coupé |
| **Interrupt Frequency** | 50 or 60 Hz                                      | 50 Hz     |
| **A4**                  | 220 to 880 Hz                                    | 440 Hz    |

## YM2413/OPLL

| Setting                 | Choices                                  | Default    |
| ----------------------- | ---------------------------------------- | ---------- |
| **Channels**            | 9 FM, or 6 FM + 5 drums                  | 9 FM       |
| **Chip Frequency**      | NTSC / MSX 3.5795 MHz, or PAL 3.5469 MHz | NTSC / MSX |
| **Interrupt Frequency** | 50 or 60 Hz                              | 50 Hz      |
| **A4**                  | 220 to 880 Hz                            | 440 Hz     |

The [pattern editor](./pattern-editor.md#ym2413-opll) page explains the two channel layouts.

## YM2203

A YM2203 has one section for the **FM** and one for the **SSG**.

| Setting                 | Choices                                                                                | Default       |
| ----------------------- | -------------------------------------------------------------------------------------- | ------------- |
| **Chip Frequency**      | TurboSound FM 3.5, ZX Spectrum 3.5469, PC-88 / PC-98 3.9936, Arcade 3, or Arcade 4 MHz | TurboSound FM |
| **Interrupt Frequency** | 48.828, 50, or 60 Hz                                                                   | 50 Hz         |
| **A4**                  | 220 to 880 Hz                                                                          | 440 Hz        |
| **FM level**            | How loud the FM is next to the SSG, 0% to 200%                                         | 100%          |

- The two parts share one clock. Set it in the FM section. The SSG runs at half of it, so its own clock is shown but cannot be changed.
- A4 is shared too, and a change in either section sets both.
- **FM level** affects playback and WAV. VGM files hold no balance, so there the player decides.
- The SSG is always a **YM** and has no ST mixing. It has the stereo, tuning table, and envelope pitch dithering settings of an AY chip. Its default tuning table is computed from the clock.
- PT3 compatibility mode is not available in a project with a YM2203.

# Effects

Effects are written in the effect column using the format **`AXYZ`**,
where `A` indicates the effect type and `XYZ` are its parameters.

Each channel starts with one effect column. Use **+** / **−** on the channel header to add or remove extra effect columns on that channel (up to 4). Commands in the same row are applied left to right.

They can also use [tables](./tables.md) as a source of parameter values: **`AXTY`** (`T`, then the table id `Y`).
For example, rather than manually alternating `S.03`, `S.05`, `S.03` to create a groove tempo,
you can put the tempo values in table 1 and simply use `S.T1`.
Commands that can run together on the same row can each use their own table (`V1T1` next to `A0T2`).

Effect parameters are hexadecimal (`0`-`9`, `A`-`F`). Table ids in `T` syntax use `0`-`9` and `A`-`Z` (for example `S.TZ`).

## Quick lookup

These are the general commands outside [PT3 mode](./import-export.md#effects-in-pt3-mode). The same `E` command can mean different things on different chips. Jump to [AY](#ay-3-8910-ym2149f), [NES](#_2a03-2a07-nes), [SAA1099](#saa1099), [OPLL](#ym2413-opll) or [YM2203 FM](#ym2203-fm).

| Purpose           | Commands                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Pitch             | [A arpeggio](#a-arpeggio), [V vibrato](#v-vibrato), [W sine vibrato](#w-sine-vibrato), [D detune](#d-detune) |
| Slide             | [1 down](#_1-slide-down), [2 up](#_2-slide-up), [P portamento](#p-portamento)                                |
| Position          | [4 instrument](#_4-instrument-position), [5 table](#_5-table-position)                                       |
| Rhythm and volume | [6 on/off](#_6-on-off), [7 note delay](#_7-note-delay), [8 volume slide](#_8-volume-slide)                   |
| Song              | [S speed](#s-speed), [J next pattern](#j-pattern-jump), [Q end](#q-song-end)                                 |

## Combining effects

An empty effect cell gives no new command. Whether the old effect keeps running depends on the command. Try these rows on a sustained AY instrument with two effect columns, starting at full volume.

| Row  | Note  | Effect 1 | Effect 2 | What to listen for                                                                            |
| ---- | ----- | -------- | -------- | --------------------------------------------------------------------------------------------- |
| `00` | `C-4` | `V158`   | `8401`   | Vibrato starts and the volume drops one step every four ticks.                                |
| `04` | `E-4` | `....`   | `....`   | The new note starts without vibrato. The volume slide keeps going.                            |
| `08` | `---` | `....`   | `8000`   | The slide stops at the current volume. Set the volume column to `F` to return to full volume. |

Three rules help when an effect seems to disappear or won’t stop.

- **Pitch slides replace each other.** Starting portamento cancels a running up or down slide and vice versa. Vibrato and arpeggio can run alongside portamento.
- **Column position matters.** A `6` command replaces a tone slide in the same column. Put them in separate columns for both to run.
- **A new note won’t clear everything.** Detune survives until you change it. Write `D.80` for normal tuning. Use `A000` to explicitly stop an arpeggio.

## Step length

In `A`, `V`, `W`, `1`, `2`, `P`, and `8`, the first digit (`X`) is the step length: how many ticks each step takes. With `1` the effect moves every tick, with `2` every second tick, and so on up to `F`.

The **Commands delay style** setting decides what `0` (or `.`) means:

| Style             | Step length `0`                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------- |
| **Bitphase**      | Same as `1` in every command                                                                |
| **VortexTracker** | `1` and `2` move one step and stop, as in Vortex Tracker. Same as `1` in the other commands |

To change it, click **Advanced module settings** in **Details**. The setting applies to every chip in the project, and to slides in the AY envelope effect column.

New projects use **Bitphase**. Imported modules, and projects saved before this setting existed, use **VortexTracker**, so they sound the same as before. [PT3 compatibility mode](./import-export.md#pt3) always uses **VortexTracker**.

## General

### A - Arpeggio

Rapidly alternates between the current note and two additional notes.

|                 |                                                                          |
| --------------- | ------------------------------------------------------------------------ |
| **Format**      | `AXYZ`                                                                   |
| **Step length** | `X` - ticks per arpeggio step (`0`-`F`)                                  |
| **Parameter**   | `Y` / `Z` - semitone offsets (`0`-`F`)                                   |
| **With table**  | `AXTY` - `Y` is table id (`0`-`9`, `A`-`Z`); offsets come from the table |
| **Stop**        | `A000` (or any `Ax00`) stops a running arpeggio                          |
| **Example**     | `A137` - step length 1, offsets +3 and +7 (minor chord)                  |

### V - Vibrato

Modulates pitch up and down.

|                 |                                           |
| --------------- | ----------------------------------------- |
| **Format**      | `VXYZ`                                    |
| **Step length** | `X` - ticks per vibrato step (`0`-`F`)    |
| **Parameter**   | `Y` speed, `Z` depth (`0`-`F`)            |
| **With table**  | `VXTY` - speed/depth from table each tick |
| **Example**     | `V158` - step length 1, speed 5, depth 8  |

Another `V` on a held note changes the speed and depth and carries the wave on. A new note, or a `V` after depth `0`, starts it from the beginning. `W` works the same way.

### W - Sine vibrato

Modulates pitch up and down in a smooth sine wave, with finer speeds than `V`.

|                 |                                                                    |
| --------------- | ------------------------------------------------------------------ |
| **Format**      | `WXYZ`                                                             |
| **Step length** | `X` - ticks per vibrato step (`0`-`F`)                             |
| **Parameter**   | `Y` speed (`0` fastest, `F` slowest), `Z` depth (`0`-`F`)          |
| **With table**  | `WXTY` - speed/depth from table each tick                          |
| **Stop**        | `W000` (or any depth `0`) stops it and returns to the note’s pitch |
| **Example**     | `W16C` - step length 1, speed 6, depth C                           |

With step length 1, one full wave takes 64 / (16 - `Y`) ticks. A longer step length multiplies that.

| `Y`   | `0` | `4` | `6` | `8` | `A`  | `C` | `E` | `F` |
| ----- | --- | --- | --- | --- | ---- | --- | --- | --- |
| Ticks | 4   | 5.3 | 6.4 | 8   | 10.7 | 16  | 32  | 64  |

`W` differs from `V` in a few ways:

- `V` moves in a triangle, and its wave always takes a multiple of 4 ticks.
- `W` starts by raising the pitch, and `V` by lowering it.

Depth uses the same units as in `V`. A channel runs one vibrato at a time, so `W` replaces `V` and the other way round.

In Furnace, `04xy` is the same wave: `Y` is 16 minus `x`, so `04AC` becomes `W16C`. On FM channels the depth matches too.

### 1 - Slide down

Gradually decreases pitch.

|                 |                                         |
| --------------- | --------------------------------------- |
| **Format**      | `1XYZ`                                  |
| **Step length** | `X` - ticks per slide step (`0`-`F`)    |
| **Parameter**   | `YZ` - step size (`00`-`FF`)            |
| **With table**  | `1XTY` - step size from table each tick |
| **Example**     | `1130` - step length 1, step size `30`  |

### 2 - Slide up

Gradually increases pitch. Same shape as slide down (`2XYZ` / `2XTY`).

**Example:** `2150` - step length 1, step size `50`.

### P - Portamento

Smoothly slides from the previous note to the current note (`PXYZ` / `PXTY`). After **OFF**, it slides from the last note that played. The first note of a channel has nothing to slide from, so it starts at its own pitch.

**Example:** `P30F` - step length 3, speed `0F`.

### 4 - Instrument position

Starts the instrument from tick `XY` (`4.XY`, hex `00`-`FF`), as if the note had already played for that many ticks. It works on a row with a note or on its own.

**Example:** `4.05` - start the instrument from tick 5.

Every macro moves to the same tick, using its own length and loop. With `4.05`, an 8-step volume macro starts from step 5. A 3-step tone macro that loops from its first step has already looped once, so it starts from step 2. Steps count from 0. If all macros have the same length, the tick is the instrument row.

- Accumulated tone, noise, and envelope values and the amplitude slide do not skip ahead. On a new note they start from zero.
- Steps after a release point still wait for a release note.
- The table does not move. Use `5.XY` for that.
- On an AY instrument with a sample, `4.XY` sets the position inside the sample.
- In PT3 compatibility mode, a tick past the last instrument row plays one silent tick and then continues from the loop, as in Vortex Tracker. With the mode off, the tick wraps around the loop.

### 5 - Table position

Sets the starting position within the table (`5.XY`).

**Example:** `5.03` - start table from row 3.

### 6 - On/Off

Alternates between playing and muting (`6.XY` / `6.TY`).

**Example:** `6.24` - on duration 2, off duration 4.

On/off and tone slides (`1`, `2`, `P`) in the same effect column replace each other, as in Vortex Tracker. `6.XY` stops a slide from that column and returns to the note's pitch. A slide stops on/off from that column and leaves the channel on or off, whichever it was at that moment. Put them in different effect columns to run both together.

A new `6.XY` starts its on duration without turning the channel on first. An on duration of `0` changes nothing on its own, so the channel does not start muted.

### 7 - Note delay

Delays the note on this channel (`7.XY`).

**Example:** `7.04` - wait 4 ticks.

### 8 - Volume slide

Slides this channel's volume (`8XYZ` / `8XTY`). `X` is the step length. `Y` raises the volume and `Z` lowers it. Both apply when they are set. `8000` stops the slide. It keeps going across new notes.

**Example:** `8203` - step length 2, down 3.

### D - Detune

Offsets channel pitch by a signed amount (`D.XY` / `D.TY`).
Doesn't reset on new notes. Use `D.80` to bring back original tuning.

`XY` is signed (`00`-`FF`, `80` = 0). `00`-`7F` negative, `81`-`FF` positive.

**Example:** `D.85` - detune +5.

### S - Speed

Changes song playback speed (`S.XY` / `S.TY`).

**Example:** `S.03` - set speed to 3.

### Q - Song end

Stops the song after this row (`Q...`).

**Example:** `Q...`

### J - Pattern jump

Goes to the next pattern after this row (`J.XY`). `XY` is the row it starts from. If that pattern is shorter, it starts from its last row. On the last position it goes to the loop point. With several chips, a jump on one moves all of them.

**Example:** `J.10` - go to row 16 of the next pattern.

## AY-3-8910/YM2149F

In the envelope effect (**Efx**) column, `A`, `V`, `1`, `2`, `P`, `6`, and `D` change the envelope period instead of a channel. `EA` also goes there. `E1` to `E6` go in a channel effect column.

### EA - Auto-envelope

Automatically calculates the envelope period from channel notes using a ratio. When active, set the envelope shape in the channel column - the envelope value is computed from the playing note. Enter in the envelope effect column only.

|                |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| **Format**     | `EAXY` or `EATY`                                                                        |
| **Parameter**  | `X` numerator (`1`-`F`), `Y` denominator (`1`-`F`) → ratio `X:Y`                        |
| **With table** | `EATY` - ratio from table `Y` each tick. `00` turns auto-envelope off until a later row |
| **Example**    | `EA32` - ratio 3:2; `EAT1` table 1                                                      |
| **Shapes**     | Works with repeating shapes `8`, `A`, `C`, `E`. Divisor 16 for `8`/`C`, 32 for `A`/`E`  |

Persists across rows until another envelope effect replaces it or a new envelope shape is written. Follows note changes in real time.

### E1 - Timer PWM min %

Sets the PWM sweep minimum duty for SID / syncbuzzer / FM timer effects that use exactly two waveform steps (for example `15 0`). Hex `00`-`FF` maps to `0`-`100`%. While sweep is `0`, min is unused; max sets the static pulse width.

|                |                                            |
| -------------- | ------------------------------------------ |
| **Format**     | `E1XY` or `E1TY`                           |
| **Parameter**  | `XY` - duty percent mapped from `00`-`FF`  |
| **With table** | `E1TY` - min duty from table `Y` each tick |
| **Example**    | `E180` - about 50% min; `E1T1` - table 1   |

Persists until a new note, note off, or a new `E1`.

### E2 - Timer PWM max %

Sets the PWM maximum duty (static pulse width when sweep is `0`). Same eligibility and mapping as `E1`.

|                |                                            |
| -------------- | ------------------------------------------ |
| **Format**     | `E2XY` or `E2TY`                           |
| **Parameter**  | `XY` - duty percent mapped from `00`-`FF`  |
| **With table** | `E2TY` - max duty from table `Y` each tick |
| **Example**    | `E29E` - about 62% max; `E2T1` - table 1   |

### E3 - Timer PWM sweep

Sets PWM sweep speed between min and max. Same eligibility and mapping as `E1`. `E300` disables sweep so max acts as static pulse width.

|                |                                               |
| -------------- | --------------------------------------------- |
| **Format**     | `E3XY` or `E3TY`                              |
| **Parameter**  | `XY` - sweep speed mapped from `00`-`FF`      |
| **With table** | `E3TY` - sweep speed from table `Y` each tick |
| **Example**    | `E310` - slow sweep; `E3T1` - table 1         |

### E4 - Timer PWM sweep shape

Selects the PWM sweep automation curve. Same eligibility as `E1`.

|                |                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------- |
| **Format**     | `E4XY` or `E4TY`                                                                              |
| **Parameter**  | `XY` - shape index: `00` triangle, `01` sine, `02` saw up, `03` saw down, `04` square (wraps) |
| **With table** | `E4TY` - shape index from table `Y` each tick                                                 |
| **Example**    | `E401` - sine; `E4T1` - table 1                                                               |

### E5 - Timer PWM sweep start

Sets the start position on the PWM sweep automation curve (`0`-`1000`, shown as `0%`-`100%` in the editor). Hex `00`-`FF` maps onto that range. Same eligibility as `E1`. Also jumps the live sweep to that position.

|                |                                                                       |
| -------------- | --------------------------------------------------------------------- |
| **Format**     | `E5XY` or `E5TY`                                                      |
| **Parameter**  | `XY` - start phase mapped from `00`-`FF` → `0`-`1000`                 |
| **With table** | `E5TY` - start phase from table `Y` each tick (also jumps live sweep) |
| **Example**    | `E580` - about halfway (`50%`); `E5T1` - table 1                      |

### E6 - Waveform

Forces this channel's tone, noise, and envelope outputs. Stays until the next `E6`. `08` and above follow the instrument again.

|                |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| **Format**     | `E6XY` or `E6TY`                                                                        |
| **Parameter**  | `XY` bits: `1` tone, `2` noise, `4` envelope. Combine them. `08` follows the instrument |
| **With table** | `E6TY` - mixer bits from table `Y` each tick                                            |
| **Example**    | `E601` tone; `E603` tone and noise; `E607` all three; `E608` instrument; `E6T1` table 1 |

## 2A03/2A07 (NES)

### E1 - Pulse width

Sets or automates square pulse width on Pulse 1 and Pulse 2. Persists through note off until a new `E1`. Use `E100` to restore the instrument duty cycle.

|               |                                                                                        |
| ------------- | -------------------------------------------------------------------------------------- |
| **Format**    | `E1XY` or `E1TY`                                                                       |
| **Parameter** | `00` restores instrument duty; `01`-`04` select duty cycles 1-4 (12.5%, 25%, 50%, 75%) |
| **Table**     | `TY` - values from table `Y` each tick (`0` = instrument duty)                         |
| **Examples**  | `E100`, `E102`, `E1T1`                                                                 |

### E2 - Sweep up

Hardware pitch sweep up on Pulse 1 / Pulse 2 (`E2XY` / `E2TY`).

`X` = sweep time (`0`-`7`), `Y` = shift (`0`-`7`). `Y = 0` disables. A new note clears the sweep unless that note has `E2` or `E3`.

**Examples:** `E247`, `E2T1`, `E200`.

### E3 - Sweep down

Same format as `E2`, sweeping down (`E3XY` / `E3TY`). A new note clears it the same way.

**Examples:** `E317`, `E3T1`, `E300`.

### E4 - Delta counter

Writes the DPCM delta counter (`$4011`) on the DPCM channel. Values above the center pull the triangle, noise, and DPCM mix down. The level stays through a new note until the next `E4`. A DPCM note cut writes it back to `00`. It does not restart a playing sample. Other channels ignore it.

|               |                                                                 |
| ------------- | --------------------------------------------------------------- |
| **Format**    | `E4XY` or `E4TY`                                                |
| **Parameter** | `XY` - delta counter, `00`-`7F`                                 |
| **Table**     | `TY` - level from table `Y` each tick                           |
| **Example**   | `E400` restores the mix; `E47F` attenuates it; `E4T1` - table 1 |

### E5 - Length counter

Loads the hardware length counter on pulse, triangle, and noise, and lets it run. The channel goes silent after that many length-counter clocks even while the note is held. A new note reloads the same length. The index stays until the next `E5`. The DPCM channel ignores it. On triangle the linear counter also runs, and whichever counter ends first silences the channel. `E500` is a real length (10 clocks), not an off switch.

Length-counter clocks are 120 Hz on 2A03. `E501` lasts a little over two seconds. `E503` is two clocks.

|               |                                                  |
| ------------- | ------------------------------------------------ |
| **Format**    | `E5XY`                                           |
| **Parameter** | `XY` - length index, `00`-`1F`                   |
| **Example**   | `E501` long; `E503` very short; `E51F` 30 clocks |

### E6 - Envelope mode

Sets bits 4 and 5 of the pulse or noise volume register (`$4000`, `$4004`, `$400C`). The mode stays until the next `E6`. Triangle and DPCM ignore it. In modes `00` and `02` the volume nibble is the hardware decay rate. In modes `01` and `03` it is a constant volume.

|               |                                                              |
| ------------- | ------------------------------------------------------------ |
| **Format**    | `E6XY`                                                       |
| **Parameter** | `00` envelope, `01` length, `02` looping, `03` constant      |
| **Example**   | `E600` decay with the length counter; `E603` constant volume |

### E7 - DPCM frequency

Sets the DPCM sample rate (`$4010` bits 0–3) on the DPCM channel. `00` is the slowest rate and `0F` is the fastest. On a note it replaces that sample's instrument pitch. On a later row it changes the rate of the sample that is already playing. The next note uses the instrument pitch again unless it has its own `E7`. Other channels ignore it.

|               |                                |
| ------------- | ------------------------------ |
| **Format**    | `E7XY`                         |
| **Parameter** | `XY` - rate index, `00`-`0F`   |
| **Example**   | `E70F` fastest; `E700` slowest |

### E8 - Linear counter

Writes the triangle linear-counter register (`$4008`). The value stays until the next `E8`, including across new notes. Other channels ignore it. `E5` still loads the length counter. `E8` decides whether the linear counter runs.

|               |                                                           |
| ------------- | --------------------------------------------------------- |
| **Format**    | `E8XY`                                                    |
| **Parameter** | `XY` - `$4008`. `00`-`7F` loads and runs, `80`-`FF` halts |
| **Example**   | `E840` runs for 64 clocks; `E8FF` holds the triangle on   |

## SAA1099

Chip commands are entered in the channel effect column. `E1`, `E2`, and `E6` stay until the next command of the same kind. `EA` stays until a newer `EA` in the same channel group. `E6` and `EA` can step a table (`E6TY`, `EATY`). The table value replaces `XY` on each tick, starting with the first row. A later command of the same kind replaces the running table.

### E1 - Stereo invert

Swaps this channel's left and right levels.

|               |                   |
| ------------- | ----------------- |
| **Format**    | `E1XY`            |
| **Parameter** | `00` off, `01` on |
| **Example**   | `E101`            |

### E2 - Noise lock

Locks the noise clock of this channel's group to the same setting as noise column `3`. A command on A, B, or C locks the first group. A command on D, E, or F locks the second.

|               |                     |
| ------------- | ------------------- |
| **Format**    | `E2XY`              |
| **Parameter** | `00` off, `01` lock |
| **Example**   | `E201`              |

### E6 - Waveform

Forces this channel's tone and noise instead of the instrument. `04` and above follow the instrument again.

|                |                                                                           |
| -------------- | ------------------------------------------------------------------------- |
| **Format**     | `E6XY` or `E6TY`                                                          |
| **Parameter**  | `XY` bits: `1` tone, `2` noise. Combine them. `04` follows the instrument |
| **With table** | `E6TY` - mixer bits from table `Y` each tick                              |
| **Example**    | `E601` tone; `E602` noise; `E603` both; `E604` instrument; `E6T1` table 1 |

### EA - Auto-envelope

Uses this channel's note as the envelope clock for its group. A–C clock channel B. D–F clock channel E. Both halves of the ratio must be `1`-`F`. A zero half turns auto-envelope off for that group. The clock channel is rewritten to `source period * X / Y`, and its tone and noise are silenced while a clocked envelope shape is running.

|                |                                                    |
| -------------- | -------------------------------------------------- |
| **Format**     | `EAXY` or `EATY`                                   |
| **Parameter**  | `X` numerator (`1`-`F`), `Y` denominator (`1`-`F`) |
| **With table** | `EATY` - ratio from table `Y` each tick            |
| **Example**    | `EA32` - ratio 3:2; `EA00` off; `EAT1` table 1     |

## YM2413/OPLL

Chip commands are entered in the channel effect column and stay until the next command of the same kind. Each of them can step a table (`E1TY`), which replaces `XY` on each tick, starting with the first row. The sound of a drum ignores all of them except `E4`.

### E1 - Patch

Plays a built-in patch instead of the instrument's own.

|                |                                                       |
| -------------- | ----------------------------------------------------- |
| **Format**     | `E1XY` or `E1TY`                                      |
| **Parameter**  | `01`-`0F` built-in patch, `00` follows the instrument |
| **With table** | `E1TY` - patch from table `Y` each tick               |
| **Example**    | `E103` piano; `E100` instrument; `E1T1` table 1       |

### E2 - Sustain

Lets notes ring after key off, instead of the **Long release** setting and macro of the instrument.

|                |                                                |
| -------------- | ---------------------------------------------- |
| **Format**     | `E2XY` or `E2TY`                               |
| **Parameter**  | `00` off, `01` on, `02` follows the instrument |
| **With table** | `E2TY` - on or off from table `Y` each tick    |
| **Example**    | `E201` on; `E202` instrument; `E2T1` table 1   |

### E3 - Modulator level

Sets how bright the custom voice is. Built-in patches ignore it. The chip holds one custom voice, so all channels that play it change.

|                |                                                                            |
| -------------- | -------------------------------------------------------------------------- |
| **Format**     | `E3XY` or `E3TY`                                                           |
| **Parameter**  | `00` the brightest, `3F` the dullest, `40` and above follow the instrument |
| **With table** | `E3TY` - level from table `Y` each tick                                    |
| **Example**    | `E310` bright; `E340` instrument; `E3T1` table 1                           |

### E4 - Drum mode

On a chip with **6 FM + 5 drums**, switches between the drums and FM 7 to FM 9. It works from any channel and changes the whole chip. On a chip with 9 FM channels it does nothing.

|                |                                             |
| -------------- | ------------------------------------------- |
| **Format**     | `E4XY` or `E4TY`                            |
| **Parameter**  | `00` FM 7 to FM 9, `01` drums               |
| **With table** | `E4TY` - on or off from table `Y` each tick |
| **Example**    | `E400` FM 7 to FM 9; `E401` drums           |

While the drums are off, the **Bass drum**, **Snare**, and **Tom** channels play as FM 7, FM 8, and FM 9, and **Cymbal** and **Hi-hat** stay silent. A drum note that is still held when they go off starts again as an FM note, so end it with `OFF` first if you don't want that. `E401` cuts the FM notes on those channels.

### E5 - Feedback and half sine

Sets how much the modulator of the custom voice feeds back into itself, or switches an operator to a half sine wave. The two keep separate values, so `E507` and `E521` work together.

|                |                                                         |
| -------------- | ------------------------------------------------------- |
| **Format**     | `E5XY` or `E5TY`                                        |
| **Parameter**  | See the table below                                     |
| **With table** | `E5TY` - feedback or half sine from table `Y` each tick |
| **Example**    | `E507` harsh; `E521` carrier half sine; `E5T1` table 1  |

| Parameter   | Effect                                             |
| ----------- | -------------------------------------------------- |
| `00` - `07` | Feedback, `00` none, `07` the most                 |
| `08`        | Feedback follows the instrument                    |
| `10` / `11` | Modulator half sine off / on                       |
| `20` / `21` | Carrier half sine off / on                         |
| `30`        | Half sine of both operators follows the instrument |
| `40` / `41` | Half sine of both operators off / on               |

### E6 to EF - Operators

Each of these sets one value of the custom voice, for one operator or for both.

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Format**     | `E6XY` or `E6TY`, same for `E7` to `EF`                                                   |
| **Parameter**  | `X` operator: `0` both, `1` modulator, `2` carrier, `3` follows the instrument. `Y` value |
| **With table** | `E6TY` - operator and value from table `Y` each tick                                      |
| **Example**    | `E612` modulator at twice the note; `E630` instrument; `E6T1` table 1                     |

| Code | Name          | `Y`                                                                             |
| ---- | ------------- | ------------------------------------------------------------------------------- |
| `E6` | Multiplier    | `0`-`F`, pitch as a multiple of the note. `0` is half the note                  |
| `E7` | Attack        | `0` never sounds, `F` the fastest                                               |
| `E8` | Decay         | `0` stays at the peak, `F` the fastest                                          |
| `E9` | Sustain level | `0` the loudest, `F` the quietest, in steps of 3 dB                             |
| `EA` | Release       | `0`-`F`, `F` the fastest                                                        |
| `EB` | Hold          | `1` stays at the sustain level until key off, `0` off                           |
| `EC` | Key rate      | `1` runs higher notes through the envelope faster, `0` off                      |
| `ED` | Key scale     | Higher notes are quieter by `0` none, `1` 1.5 dB, `2` 3 dB, `3` 6 dB per octave |
| `EE` | Tremolo       | `1` wobbles the level at 3.7 Hz, `0` off                                        |
| `EF` | Vibrato       | `1` wobbles the pitch at 6.4 Hz, `0` off                                        |

The two operators keep separate values, so `E612` and `E621` work together. A table runs for the whole command, so the next command of the same kind stops it, also for the other operator. In `E5` that covers feedback and half sine.

`E5` to `EF` win over the instrument and its macros while a note is held. Built-in patches ignore them. The chip holds one custom voice, and the channel that started it last sets it for all channels that play it.

## YM2203 FM

Chip commands work as on the YM2413: they stay until the next command of the same kind, and each of them can step a table (`E1TY`). Every channel has its own voice, so a command changes only the channel it is on. The **SSG** channels use the AY effects.

### E1 - Algorithm

Sets how the four operators are connected.

|                |                                                  |
| -------------- | ------------------------------------------------ |
| **Format**     | `E1XY` or `E1TY`                                 |
| **Parameter**  | `00`-`07` algorithm, `08` follows the instrument |
| **With table** | `E1TY` - algorithm from table `Y` each tick      |
| **Example**    | `E107` four carriers; `E108` instrument          |

### E2 - Feedback

Sets how much operator 1 feeds back into itself.

|                |                                                       |
| -------------- | ----------------------------------------------------- |
| **Format**     | `E2XY` or `E2TY`                                      |
| **Parameter**  | `00` none, `07` the most, `08` follows the instrument |
| **With table** | `E2TY` - feedback from table `Y` each tick            |
| **Example**    | `E207` harsh; `E208` instrument                       |

### E3 to E6 - Operator level

`E3` sets the level of operator 1, `E4` operator 2, `E5` operator 3, and `E6` operator 4. On a modulator this is brightness, on a carrier it is loudness.

|                |                                                                     |
| -------------- | ------------------------------------------------------------------- |
| **Format**     | `E3XY` or `E3TY`, same for `E4` to `E6`                             |
| **Parameter**  | `00` the loudest, `7F` silent, `80` and above follow the instrument |
| **With table** | `E3TY` - level from table `Y` each tick                             |
| **Example**    | `E310` bright; `E380` instrument; `E3T1` table 1                    |

### E7, E8 and EC to EF - Operators

|                |                                                                                   |
| -------------- | --------------------------------------------------------------------------------- |
| **Format**     | `E7XY` or `E7TY`, same for the others                                             |
| **Parameter**  | `X` operator: `0` all, `1`-`4` one of them, `5` follows the instrument. `Y` value |
| **With table** | `E7TY` - operator and value from table `Y` each tick                              |
| **Example**    | `E712` operator 1 at twice the note; `E750` instrument; `E7T1` table 1            |

| Code | Name            | `Y`                                                            |
| ---- | --------------- | -------------------------------------------------------------- |
| `E7` | Multiplier      | `0`-`F`, pitch as a multiple of the note. `0` is half the note |
| `E8` | Operator detune | `0`-`6`, `3` in tune                                           |
| `EC` | Sustain level   | `0` the loudest, `F` the quietest                              |
| `ED` | Release         | `0`-`F`, `F` the fastest                                       |
| `EE` | Key scale       | `0`-`3`, runs higher notes through the envelope faster         |
| `EF` | SSG-EG          | `0` off, `1`-`8` [envelope shapes](./instruments.md#ssg-eg)    |

### E9 to EB - Rates

Rates go from `00` to `1F`, so the operator is added to the value.

|                |                                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Format**     | `E9XY` or `E9TY`, same for `EA` and `EB`                                                                          |
| **Parameter**  | `00`-`1F` all operators. Add `20` for operator 1, `40` for 2, `60` for 3, `80` for 4. `A0` follows the instrument |
| **With table** | `E9TY` - operator and rate from table `Y` each tick                                                               |
| **Example**    | `E91F` fastest attack; `E92A` operator 1 at `0A`; `E9A0` instrument                                               |

| Code | Name         | Value                                                                                   |
| ---- | ------------ | --------------------------------------------------------------------------------------- |
| `E9` | Attack       | `00` never sounds, `1F` the fastest                                                     |
| `EA` | Decay        | `00` stays at the peak, `1F` the fastest                                                |
| `EB` | Sustain rate | How fast the held note fades after the decay. `00` holds it. **Fade** in the instrument |

The operators keep separate values, so `E712` and `E721` work together. Commands win over the instrument and its macros while a note is held.

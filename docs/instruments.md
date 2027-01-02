<script setup>
import Listen from "./.vitepress/theme/Listen.vue"
</script>

# Instruments

An instrument decides how a note sounds on a chip. You write its number next to a note in the [pattern editor](./pattern-editor.md), and the same note can sound like a bass, a bell, or a drum.

Every chip makes sound in its own way, so each chip type has its own instrument editor. The panel around it, and the way macros work, are the same everywhere.

<img src="./images/instrument-macros.webp" alt="The instruments panel with the macros of a snare drum" width="460">

## The instruments panel

The list at the top shows your instruments. Click one to edit it. When a project has several chip types, tabs above the list switch between them.

| Button       | What it does                                                          |
| ------------ | --------------------------------------------------------------------- |
| **Add**      | Creates a new instrument with the next free number                    |
| **Save**     | Writes the selected instrument to a `.json` file                      |
| **Load**     | Reads a `.json` file into the selected instrument, replacing it       |
| **Presets**  | Replaces the selected AY instrument with a ready-made one             |
| Copy, remove | Small icons on each instrument. The last instrument cannot be removed |
| **Hex**      | Shows values in hexadecimal                                           |
| Expand       | Makes the panel wide, with more room for the editor (`Mod+\`)         |

- Chips of the same type share their instruments. Two AY chips use one list, and so does the SSG of a YM2203.
- Instruments are numbered `01` to `ZZ`, and a number belongs to one instrument in the whole project. Double-click the number to change it. The patterns follow.
- **Name** and **color** help you find the instrument. The color also marks its notes in the pattern editor.
- `Mod`+click an instrument number in a pattern to open it here.

In [PT3 compatibility mode](./import-export.md#pt3) each AY has its own 31 instruments, `1` to `V`.

::: tip Presets
**Presets** has drums (drum, noise break, kicks, glass break, snare) and leads (simple tone, noise shift) for AY chips. Take one apart to see how it works.
:::

### Preview

The **Preview playground** under the editor plays the instrument without touching the song. Click its note field and use the piano keys or a MIDI keyboard. The fields beside it, such as volume, table, and envelope, stand in for the pattern columns. To hide it, turn off **Settings → General → Show Preview Playground**.

## Macros

A macro is a list of values that plays while the note sounds. It moves one step per tick, 50 times per second at 50 Hz. A volume macro of `15 12 9 6 3 0` fades out in six ticks.

Almost everything in an instrument can have a macro: volume, pitch, noise, and the parts of an FM voice. Together they make the sound change over time.

| To do this            | Do this                                                           |
| --------------------- | ----------------------------------------------------------------- |
| Draw values           | Drag across the steps                                             |
| Change the length     | Drag the length handle, or click **+** and **−**. Up to 512 steps |
| Move the loop         | Drag the loop handle                                              |
| Set the release point | Right-click a step. Right-click it again to clear it              |
| Type values           | Use the text field, with spaces between the values                |
| See more of a range   | Scroll with the mouse wheel over a tall macro                     |

In the text field, `|` marks the loop and `/` marks the release point. `15 | 12 10 12 / 8 5 2 0` starts at 15, repeats 12, 10, 12 while the note is held, and ends with 8, 5, 2, 0.

Macros that belong together, such as tone, noise, and volume on an AY, share one length and loop. On the NES each macro has its own.

![A macro with a loop and a release point](./images/macro-loop-release.svg)

### Loop

After its last step, a macro goes back to the loop step and keeps playing. To make a macro play once and hold its last value, put the loop on the last step. A looped macro with two or three volume steps makes a tremolo, and a looped pitch macro makes a vibrato.

### Release point

With a release point, a macro stays in the steps before it for as long as the note is held. It repeats from the loop step, or holds the last of those steps when the loop is further on. A release note (`===`, typed with `\`) moves it on to the steps after the release point. Use it for sounds that fade out when the note ends.

After the release, the macro plays to its end. Then it loops if the loop is at or after the release point, and holds its last value if not.

`OFF` cuts the note, so the steps after the release point do not play.

### Common macros

Most chips have these:

- **Volume** - the level of each step. It works together with the volume column of the pattern.
- **Amplitude slide** - moves the volume up or down a little on each step, and adds up over time. A one-step macro with a slide down is the quickest way to fade a note.
- **Tone offset** - moves the pitch by a number of chip steps.
- **Accumulation** - adds the offset again on each step instead of setting it. A tone offset with accumulation makes a steady slide, as in a kick drum.
- **Retrigger** - starts the hardware envelope again on that step.

## AY-3-8910/YM2149F

An AY channel plays a square tone, noise, or both, with a volume or a hardware envelope. The instrument has three tabs: **Mixer**, **Timer Effects**, and **Sample**.

### Mixer

| Macro              | Values            | What it does                                                       |
| ------------------ | ----------------- | ------------------------------------------------------------------ |
| Volume             | `0` to `15`       | Level of the step                                                  |
| Amplitude slide    | Up, down, off     | Moves the volume by one each tick                                  |
| Tone               | On, off           | Lets the square tone through                                       |
| Noise              | On, off           | Lets the noise through                                             |
| Envelope           | On, off           | Uses the hardware envelope instead of the volume                   |
| Tone offset        | `-4096` to `4095` | Added to the tone period, so a positive value lowers the pitch     |
| Noise offset       | `-31` to `31`     | Added to the noise period from the **NO** column                   |
| Envelope offset    | `-255` to `255`   | Added to the envelope period from the **Env** column               |
| Envelope shape     | `0` to `15`       | `0` uses the shape from the pattern. Other values write that shape |
| Envelope retrigger | On, off           | Starts the envelope again                                          |

Tone, noise, and envelope offsets each have their own **Accumulation**.

The envelope shapes are:

![The hardware envelope shapes of an AY](./images/ay-envelope-shapes.svg)

| Shape        | Sound                           |
| ------------ | ------------------------------- |
| `1`-`3`, `9` | Falls once, then silent         |
| `4`-`7`      | Rises once, then silent         |
| `8`          | Falls, over and over (sawtooth) |
| `A`          | Falls and rises, over and over  |
| `B`          | Falls once, then stays loud     |
| `C`          | Rises, over and over (sawtooth) |
| `D`          | Rises once, then stays loud     |
| `E`          | Rises and falls, over and over  |
| `F`          | Turns the envelope off          |

::: tip A simple drum
Turn on tone and noise for the first step or two, then only tone. Give the tone offset a positive value with accumulation so the pitch drops, and let the volume fall to 0.
:::

**Classic** shows the mixer as a table with one row per step, as in Vortex Tracker II. Both views edit the same instrument. To always use it, turn on **Settings → AY/YM → Classic Instrument Editor**. PT3 compatibility mode always uses it.

### Timer effects

Timer effects change the sound of a channel many times within one tick, at the pitch of the note. They give the AY sounds it does not have by itself. On real hardware they need a machine with free timers, such as the Atari ST.

<img src="./images/ay-timer-effects.webp" alt="The Timer Effects tab" width="460">

| Effect         | What it does                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| **SID**        | Switches the volume through a short waveform. `15 0` gives the classic SID voice                       |
| **Syncbuzzer** | Starts the hardware envelope again and again with the shapes in its waveform, for harsh, bright basses |
| **FM**         | Switches the tone between pitch offsets, fast enough to change the timbre                              |
| **Env FM**     | Does the same to the envelope period                                                                   |

SID and syncbuzzer cannot run together. FM and Env FM can be added to either of them, or used alone.

- **Waveform** - click a step to edit the list of values. SID takes volumes (`15 0`), syncbuzzer takes envelope shapes (`8`), and FM takes offsets (`0 7` or `0 16 0 -16`).
- **Offsets** of FM and Env FM are in semitones, or in raw period steps.
- **Semi** and **Period** set the speed of the effect relative to the note. Move the period a little to make the sound beat.

To give the timer effect a pitch of its own in the song, use a [timer notes](./pattern-editor.md#timer-notes) column.

#### Pulse width

With exactly two waveform steps, SID, syncbuzzer, and FM also have a pulse width (PWM). It sets how long the first step lasts compared to the second.

| Field                                    | What it does                                                     |
| ---------------------------------------- | ---------------------------------------------------------------- |
| Max %                                    | The width when the sweep is `0`. `50` is a symmetric wave        |
| Min %                                    | The other end of the sweep                                       |
| Sweep                                    | How fast the width moves between min and max. `0` keeps it still |
| Sweep shape                              | Triangle, sine, saw up, saw down, or square                      |
| Sweep start                              | Where in the sweep a note begins                                 |
| **Don't restart PWM sweep on new notes** | Lets the sweep run on across notes                               |

The effects [`E1` to `E5`](./effects.md#e1-timer-pwm-min) change these from the pattern.

### Sample

**Load sample** reads an audio file and turns it into 8-bit mono, up to 16 KB. An instrument with a sample does not use its mixer and timer effects.

- **Start** and **end** pick the part of the file that plays.
- **Loop** repeats from the loop start. Without it, the sample plays once.
- **Sample rate** sets the speed, from 1000 to 65535 Hz. **Reset** brings back the rate of the file.
- The sample plays at its own speed on `C-4`, and faster or slower on other notes.
- [`4.XY`](./effects.md#_4-instrument-position) starts it from a later position.

An AY plays samples through its 4-bit volume, so loud, short sounds such as drums and voices work best.

## 2A03/2A07 (NES)

The instrument has two tabs: **APU** for the pulse, triangle, and noise channels, and **DPCM** for samples. One instrument can be used on any channel. Macros that a channel does not have do nothing there.

### APU

| Macro         | Values            | Channels     | What it does                                                                    |
| ------------- | ----------------- | ------------ | ------------------------------------------------------------------------------- |
| Volume / rate | `0` to `15`       | Pulse, noise | The level, or the speed of the fade when **Envelope** is on                     |
| Envelope      | On, off           | Pulse, noise | Uses the hardware fade-out instead of a fixed level                             |
| Retrigger     | On, off           | All          | Starts the note again on that step                                              |
| Duty          | 12.5, 25, 50, 75% | Pulse, noise | Pulse width. On noise, 12.5% and 50% are normal noise, 25% and 75% are metallic |
| Tone offset   | `-4096` to `4095` | All          | Added to the period                                                             |
| Sweep         | On, off           | Pulse        | Turns on the hardware pitch sweep                                               |
| Sweep rate    | `0` to `7`        | Pulse        | How often the sweep moves. `0` is the fastest                                   |
| Sweep shift   | `-7` to `7`       | Pulse        | Size of each move. Negative goes up, positive goes down, `0` is off             |
| Sound length  | `0` to `511`      | Not DPCM     | Ends the note by itself. `0` holds it                                           |

The triangle has no volume. It is either on or off.

### DPCM

The DPCM channel plays samples. The tab is a table with one row per key, so one instrument can hold a whole drum kit.

| Column | What it does                                                      |
| ------ | ----------------------------------------------------------------- |
| Sample | The sample this key plays                                         |
| Pitch  | Playback speed, `0` to `15`. `15` is the fastest and the cleanest |
| Loop   | Repeats the sample until the next note or `OFF`                   |
| Delta  | Sets the start level, `0` to `127`. **Off** leaves it as it is    |

**Load** takes `.dmc` files, and WAV or other audio files, which it converts. **Quality** picks the speed the file is converted for: a higher one sounds better and takes more space. One sample holds up to 4081 bytes, so longer files are cut. All samples of a project together can take 256 KB.

## SAA1099

Each channel has a separate level for left and right, so an instrument can move across the stereo field.

| Macro               | Values            | What it does                                                 |
| ------------------- | ----------------- | ------------------------------------------------------------ |
| Left / right volume | `0` to `15`       | The level on each side                                       |
| Amplitude slide     | Up, down, off     | Moves both sides together                                    |
| Tone                | On, off           | Lets the tone through                                        |
| Tone offset         | `-2048` to `2047` | Moves the pitch. A positive value lowers it                  |
| Noise               | On, off           | Lets the noise through                                       |
| Noise offset        | `-3` to `3`       | Added to the **N** column, and wraps around from `3` to `0`  |
| Envelope shape      | `00` to `83`      | `00` follows the **E** column. Other values write that shape |
| Retrigger           | On, off           | Starts the envelope again                                    |

The noise of a group is shared by its three channels. `0` is the highest noise, `1` is lower, `2` is the lowest, and `3` ties it to the pitch of channel A or D.

The envelope belongs to channels **C** and **F**. The [pattern editor](./pattern-editor.md#saa1099) page lists its shapes.

## YM2413/OPLL

An FM sound is made of two operators. The **carrier** is the one you hear. The **modulator** bends the wave of the carrier, which makes it brighter or harsher.

<img src="./images/opll-voice.webp" alt="The voice editor of a YM2413 instrument" width="460">

### Voice

**Patch** picks one of the 15 sounds built into the chip, **Custom**, or **Drums**:

| Patch | Sound    | Patch | Sound       | Patch | Sound           |
| ----- | -------- | ----- | ----------- | ----- | --------------- |
| `1`   | Violin   | `6`   | Oboe        | `11`  | Harpsichord     |
| `2`   | Guitar   | `7`   | Trumpet     | `12`  | Vibraphone      |
| `3`   | Piano    | `8`   | Organ       | `13`  | Synth Bass      |
| `4`   | Flute    | `9`   | Horn        | `14`  | Acoustic Bass   |
| `5`   | Clarinet | `10`  | Synthesizer | `15`  | Electric Guitar |

Changing any control of a built-in patch turns it into a **Custom** one, so a built-in patch is a good place to start.

::: warning One custom voice
The chip holds only one custom voice at a time. When two channels play different custom instruments, both sound like the one that started last. Built-in patches have no such limit.
:::

| Control                | Values               | What it does                                                          |
| ---------------------- | -------------------- | --------------------------------------------------------------------- |
| Level (modulator)      | `0` to `63`          | How much the modulator bends the carrier. `0` is the brightest        |
| Feedback (modulator)   | `0` to `7`           | Feeds the modulator back into itself, up to noise                     |
| Attack, Decay, Release | `0` to `15`          | Speed of each part of the envelope. `15` is the fastest               |
| Sustain                | `0` to `15`          | The level after the decay. `0` is the loudest                         |
| Multi                  | `0` to `15`          | Pitch of the operator as a multiple of the note. `0` is half the note |
| Scale                  | `0`, `1.5`, `3`, `6` | Makes higher notes quieter, in dB per octave                          |
| Sine / Half sine       | -                    | Waveform. The half sine is brighter                                   |
| Tremolo, Vibrato       | On, off              | Wobbles the level at 3.7 Hz, or the pitch at 6.4 Hz                   |
| Hold                   | On, off              | Stays at the sustain level until the note ends                        |
| Key rate               | On, off              | Runs higher notes through the envelope faster                         |

With a decay of `0` the operator stays at full level and never reaches the sustain level. The waveform above the operators shows the start of the note.

**Long release** lets notes ring longer after `OFF`. **Drums follow the note** lets the note change the pitch of the drums. The [pattern editor](./pattern-editor.md#ym2413-opll) page explains the drum channels.

### Macros

The **Macros** tab has three parts: **General**, **Modulator**, and **Carrier**. In the macros that change the voice, `-1` or **–** keeps the value from the **Voice** tab.

- **Volume** has 16 steps of 3 dB.
- **Tone offset** goes from `-2048` to `2047`, with 16 steps in a semitone. A positive value lowers the pitch.
- **Patch** switches the built-in patch on each step. `0` is the instrument's own patch.
- **Brightness** makes the modulator stronger. A positive value is brighter, a negative one is duller. Move it over time for a sound that opens or closes, like a filter.

Built-in patches ignore the macros of the operators.

## YM2203

A YM2203 has two parts. The **SSG** channels use [AY instruments](#ay-3-8910-ym2149f). The **FM** channels have their own, described here.

<img src="./images/ym2203-voice.webp" alt="The voice editor of a YM2203 FM instrument" width="460">

### Voice

Each FM voice has four operators. The **algorithm** says how they are connected. Operators at the end of a chain are carriers, which you hear. The others are modulators, which shape the sound of the next operator.

![The eight algorithms of a YM2203 voice](./images/fm-algorithms.svg)

| Algorithm | Connection                       | Carriers   | Good for                      |
| --------- | -------------------------------- | ---------- | ----------------------------- |
| `0`       | 1 → 2 → 3 → 4                    | 4          | Basses, distorted guitars     |
| `1`       | 1 and 2 → 3 → 4                  | 4          | Basses, harps                 |
| `2`       | 1 and (2 → 3) → 4                | 4          | Basses, brass, pianos         |
| `3`       | (1 → 2) and 3 → 4                | 4          | Strings, chimes               |
| `4`       | 1 → 2, 3 → 4                     | 2, 4       | Bells, electric pianos, drums |
| `5`       | 1 → 2, 3, and 4                  | 2, 3, 4    | Brass, organs                 |
| `6`       | 1 → 2, with 3 and 4 on their own | 2, 3, 4    | Organs, mallets, drums        |
| `7`       | All four on their own            | 1, 2, 3, 4 | Organs, chords                |

<Listen title="Compare YM2203 algorithms" :clips="{
  'fm-0': '0', 'fm-1': '1', 'fm-2': '2', 'fm-3': '3',
  'fm-4': '4', 'fm-5': '5', 'fm-6': '6', 'fm-7': '7'
}" />

Compare **0** with **7** first. In **0** you hear operator 4 at the end of a chain. In **7** you hear all four operators directly. Then try **4** to hear two shorter chains. Each clip plays the same 220 Hz note with the default operator settings and feedback. The clips have matching peak levels so you can focus on the tone.

**Feedback**, `0` to `7`, feeds operator 1 back into itself.

The waveform shows the start of the note. With the panel expanded (`Mod+\`), all four operators appear at once.

Each operator has:

| Control  | Values          | What it does                                                                              |
| -------- | --------------- | ----------------------------------------------------------------------------------------- |
| On       | On, off         | Turn it off to take the operator out of the voice                                         |
| Level    | `0` to `127`    | `0` is the loudest, in steps of 0.75 dB. Loudness on a carrier, brightness on a modulator |
| Attack   | `0` to `31`     | How fast the sound starts. `31` is the fastest                                            |
| Decay    | `0` to `31`     | How fast it falls to the sustain level. `0` stays at full level                           |
| Sustain  | `0` to `15`     | The level after the decay, in steps of 3 dB. `0` is the loudest                           |
| Decay 2  | `0` to `31`     | How fast a held note fades after that. `0` holds it. Also called sustain rate or D2R      |
| Release  | `0` to `15`     | How fast it ends after `OFF`                                                              |
| Multi    | `0` to `15`     | Pitch as a multiple of the note. `0` is half the note                                     |
| Detune   | `-3` to `3`     | Moves the operator slightly out of tune, for a wider sound                                |
| Key rate | `0` to `3`      | Runs higher notes through the envelope faster                                             |
| SSG-EG   | Off, `1` to `8` | Repeats or turns around the envelope                                                      |

Every FM channel has its own voice, so three channels can play three different instruments.

### Pitch block

The chip plays pitch in eight ranges, called blocks. Each block reaches one octave higher than the one before. **Pitch block** picks the range and does not transpose the note.

- **Auto** uses the lowest block that fits the note, which gives the most exact pitch.
- **`0` to `7`** locks one block for every note of the instrument.

Detune and **Key rate** depend on the block, so a slide into another block can change the tone. A locked block keeps them nearly the same over the whole range.

The list shows the highest note of each block for the chip clock of the song. At 3.5 MHz, block `4` reaches `F#5`. Notes above it, also from slides, tables, and vibrato, stay at that highest pitch. In a high block, low notes get less exact.

Each [operator column](./pattern-editor.md#extended-channel-3) uses the block of its own instrument.

### SSG-EG

![The eight SSG-EG shapes](./images/ssg-eg-shapes.svg)

| Value | Shape           | Value | Shape         |
| ----- | --------------- | ----- | ------------- |
| `1`   | Repeat down     | `5`   | Repeat up     |
| `2`   | Down once       | `6`   | Up, then loud |
| `3`   | Down and up     | `7`   | Up and down   |
| `4`   | Down, then loud | `8`   | Up once       |

The speed comes from **Decay** and **Decay 2** of the operator. Use it with attack `31`.

### Macros

The **Macros** tab has a **General** part and one part for each operator. `-1` keeps the value from the **Voice** tab.

- **Volume** goes from `0` to `127`, in steps of 0.75 dB.
- **Tone offset** works as on the YM2413, with 16 steps in a semitone.
- **Brightness**, `-127` to `127`, does the same for all modulators of the voice together.
- **Algorithm** and **Feedback** change the voice while the note plays.
- Each operator has macros for its own controls.

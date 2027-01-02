# Glossary

- `Chiptune` - music made for the sound chips of old computers and consoles. Before audio hardware settled on playing recorded samples, each chip had its own distinct sound.
- `Chip` - a self-contained sound synthesizer on an integrated circuit, common from the late 1970s until the mid 2000s. In Bitphase, each chip added to a project has its own patterns, and several chips play together. A chip can be made of other chips: a YM2203 has an FM part and an SSG part.
- `Tracker` - a music editor that works like a list. Events such as notes are written from top to bottom across several channels, and play one row at a time.
- `Project` - everything that belongs to one tune, saved as a `.btp` file: its chips, patterns, order, instruments, tables, and settings. Files made by other trackers are called modules.
- `Pattern` - a block of rows with notes and other events, like a page of a spreadsheet. See [Pattern editor](./pattern-editor.md).
- `Row` - one step of a pattern. It lasts as many ticks as the speed says.
- `Channel` - one voice of a chip. In the pattern editor, each channel is a group of columns next to the others.
- `Virtual channel` - an extra pattern column that shares one hardware channel with another. See [Virtual channels](./pattern-editor.md#mute-solo-and-virtual-channels).
- `Piano roll` - an experimental view of the same pattern data, with pitch on the vertical axis and time on the horizontal axis. See [Piano roll](./piano-roll.md).
- `Order` - the list that says which patterns play, and in what sequence. See [Order list](./order-list.md).
- `Instrument` - the settings that give a note its sound on a chip. See [Instruments](./instruments.md).
- `Macro` - a list of values inside an instrument, such as volumes or pitch offsets. It moves one step per tick. See [Macros](./instruments.md#macros).
- `Table` - a list of semitone offsets that moves one row per tick, for arpeggios and short melodies. Other trackers call it an arpeggio macro or an ornament. See [Tables](./tables.md).
- `Envelope` - how a sound changes over time, usually its volume. Some chips have a hardware envelope generator that does this by itself.
- `Effect` - a command in a pattern that changes how a channel plays, such as a slide or vibrato. See [Effects](./effects.md).
- `Tick` - the smallest step of playback. Macros, tables, and most effects move once per tick.
- `Interrupt rate` - the number of ticks per second, usually 50 or 60.
- `Speed` - the number of ticks in one row. A higher speed plays slower.

## Sound and synthesis

- **PSG** — programmable sound generator. Also the name of a [register dump format](./import-export.md#psg).
- **SSG** — the AY-style sound generator inside a YM2203. Its three channels sit beside the three FM channels.
- **PWM** — pulse-width modulation. The fraction of each cycle spent high changes over time.
- **FM** — frequency modulation. One oscillator changes the pitch of another fast enough to change its tone.
- **Operator** — an oscillator with its own envelope. Its position in an FM algorithm determines its job.
- **Carrier** — an operator you hear directly. Its level changes the loudness of its part of the sound.
- **Modulator** — an operator that shapes another operator’s sound. Its level changes how strongly it does that.
- **Algorithm** — the connections between operators. [Listen to the eight YM2203 algorithms](./instruments.md#ym2203).
- **Feedback** — feeding an operator’s output back into itself.
- **Attenuation** — how much a signal is turned down. A higher attenuation value means a quieter signal.
- **ADSR** — attack, decay, sustain and release. A note rises, falls toward a held level, then dies away when released.
- **SSG-EG** — a mode that makes an FM operator’s envelope repeat or change direction. See [the eight shapes](./instruments.md#ssg-eg).
- **CSM** — Composite Sine-wave Modeling. A timer repeatedly restarts the operators on [YM2203 FM channel 3](./pattern-editor.md#csm).

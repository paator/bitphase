# Bitphase documentation

Bitphase is a modern chiptune tracker for creating music on retro sound chips. It runs in the browser, and as a desktop app. Compose for AY/YM, NES, SAA1099, YM2203, or YM2413/OPLL, and mix chips in one project. You can layer chips the way real hardware does, or invent a combination of your own.

Open the tracker at [bitphase.app](https://bitphase.app/), [install it](./getting-started.md#open-the-tracker), or [build it yourself](./building.md).

## Current chip support

| Chip                                                     | Import                      | Export                                   |
| -------------------------------------------------------- | --------------------------- | ---------------------------------------- |
| AY-3-8910/YM2149F (ZX Spectrum, MSX, Atari ST)           | PT3, VT2, TAYM, PSG         | WAV, PT3, PSG, TAYM, SNDH, VGM, NSF, TAP |
| 2A03/2A07 (NES, Famicom)                                 | FamiTracker, Dn-FamiTracker | WAV, VGM, NSF                            |
| SAA1099 (SAM Coupé, Creative Music System, Game Blaster) | E-Tracker                   | WAV, VGM                                 |
| YM2203 (TurboSound FM, PC-88)                            | -                           | WAV, VGM, TAP                            |
| YM2413/OPLL (MSX-MUSIC, FM-PAC, Japanese Master System)  | -                           | WAV, VGM                                 |

For a YM2203, [PSG, TAYM and SNDH](./hardware.md) can also export the SSG part alone.

## What's in these docs

### Start

- [Getting started](./getting-started.md) - open or install Bitphase, create a project, and find your way around
- [Editing on a phone](./phone.md) - enter notes, arrange patterns and switch to the player
- [Glossary](./glossary.md) - the terms used in these docs

### Writing music

- [Pattern editor](./pattern-editor.md) - columns, editing, selection, virtual channels, and AY helpers
- [Order list](./order-list.md) - arrange patterns, loop marker, clone and make unique
- [Effects](./effects.md) - every pattern effect, for all chips and for each chip
- [Keyboard](./keyboard.md) - note entry, MIDI, and default shortcuts
- [Piano roll](./piano-roll.md) - experimental pitch grid for the same pattern data
- [Lua scripts](./scripts.md) - batch edits on a selection

### Instruments and chips

- [Instruments](./instruments.md) - macros, and the instrument editor of each chip
- [Tables](./tables.md) - arpeggios, ornaments, and values for effects
- [Chip settings](./chip-settings.md) - title, speed, clocks, tuning, stereo, and dithering
- [Chip limits](./chip-limits.md) - find out which channels share a sound or interrupt each other

### Project files

- [Saving and recovery](./recovery.md) - keep a separate copy or recover a session
- [Import & export](./import-export.md) - projects, modules, WAV, PT3, PSG, TAYM, SNDH, VGM, NSF, and TAP
- [Choosing an export](./hardware.md) - match your project to a player or machine

### App

- [Settings](./settings.md) - app preferences, appearance, and themes
- [Building from source](./building.md) - local setup, builds and [command-line export](./building.md#command-line-export)

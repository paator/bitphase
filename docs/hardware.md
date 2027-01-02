# Choosing an export

Keep a `.btp` as your working copy. For a listener who just wants to press Play, choose **WAV**. For a chip player or a real machine, start with the destination.

## What survives export?

| Destination                  | Format                                 | What you get                                                    | What to check                                                                                                              |
| ---------------------------- | -------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Audio player or DAW          | [WAV](./import-export.md#wav)          | A mix or separate channel recordings                            | The loop is rendered a fixed number of times. No editable patterns.                                                        |
| Another AY tracker           | [PT3](./import-export.md#pt3)          | Editable patterns, instruments and ornaments within PT3 limits  | Convert a copy. No timer instruments, fractional envelope periods or virtual channels. Set clock and stereo in the player. |
| AY register player           | [PSG](./import-export.md#psg)          | One register snapshot per interrupt per chip                    | Changes between interrupts are lost.                                                                                       |
| AY player with timer support | [TAYM](./import-export.md#taym-export) | Register frames plus timer data                                 | Confirm the player supports TAYM. Multiple AY chips produce separate files in a ZIP.                                       |
| Atari ST                     | [SNDH](./import-export.md#sndh)        | One AY stream with a player header                              | Uses a PSG dump and a fixed 50 Hz timer tag.                                                                               |
| Multi-chip player            | [VGM](./import-export.md#vgm)          | One register stream including AY timer writes and NES DPCM data | At most two of each chip type. Check that the player supports the full combination.                                        |
| NES or Sunsoft 5B player     | [NSF](./import-export.md#nsf)          | One NES, one AY as 5B, or both, with the order loop point       | AY pitch is retuned to the 5B clock. Dendy uses NTSC.                                                                      |
| ZX Spectrum 128K             | [TAP](./import-export.md#tap)          | A loader, player and packed music                               | Pick the player below. Playback follows the machine’s 50 Hz interrupt.                                                     |

A format can appear even when it only covers part of your project. For a **YM2203**, PSG, TAYM and SNDH carry the SSG part only. Choose VGM or WAV for both FM and SSG, or TurboSound FM on a compatible Spectrum.

## Which TAP player?

- **One AY with timer effects** — use **AYMax**. It plays one timer effect at a time. Check the packed music and sample sizes separately.
- **One or two AY chips with ordinary register writes** — use **PSG**. A two-chip tune needs TurboSound. Timer rewrites between frames disappear.
- **One or two YM2203 chips** — use **TurboSound FM**. It includes extended channel 3 and CSM, leaves out other chips and requires the FM card. Set the project clock to **3.5 MHz** to match the card.

## Check the result

Compare the opening, a busy passage and the loop point against a WAV from the same project. If pitch alone changes, check the chip clock and tuning table. If the rows run at a different speed, check the interrupt rate. For example, 60 frames take one second at 60 Hz and 1.2 seconds on a 50 Hz tape player.

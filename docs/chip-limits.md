# Chip limits

If one part changes sound when another starts, loop the pattern with **F6**. Listen to the affected channel alone with **F8**, then press **F8** again and listen for the row where the full mix changes.

## Which channels affect each other?

| Chip                          | What the channels share                                                                                    | What to check                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| AY/YM and the SSG in a YM2203 | A, B and C have separate tones but one noise generator and one hardware envelope per chip.                 | Look at **NO**, **Env** and **Efx** on the left. A new envelope shape can restart the envelope on other channels using it.      |
| SAA1099                       | A–C share one noise source and D–F another.                                                                | Noise mode `3` follows the pitch of A or D. Moving a note there can change noise elsewhere in the group.                        |
| YM2413/OPLL                   | All melodic channels using the custom patch share one voice definition.                                    | The last custom instrument to start changes the others too. Try a built-in patch on one part.                                   |
| YM2203 FM                     | FM 1, 2 and 3 have separate voices. The operator columns of FM 3 share its algorithm and feedback.         | Check the [operator assignments](./pattern-editor.md#extended-channel-3). A modulator needs an audible carrier.                 |
| NES                           | Each channel has a particular job. The two pulses, triangle, noise and DPCM respond to different controls. | A pulse duty change won’t affect the triangle. Check the [DPCM key map](./instruments.md#dpcm) if only certain keys are silent. |

## Why did a note disappear?

**Virtual channels.** A1 and A2 are two places to write for the same hardware voice. The leftmost sounding part takes priority. If A1 holds a note over A2’s entry, try ending it with `OFF` before A2 starts. For two simultaneous voices, use A and B. [Timer notes](./pattern-editor.md#timer-notes) and FM operator columns have special roles.

**OPLL drums.** The rhythm section uses FM 7–9. In a pattern that switches modes, a drum can cut a melodic note there, and a new melodic note there can cut the drums. On the same row the channel farther right wins. Move a sustained part to FM 1–6. With pitch tracking enabled, snare and hi-hat share pitch, as do tom and cymbal.

## What changes with a second chip?

Two AY chips have two independent hardware envelopes. They normally share an instrument list, so editing an instrument can still change both parts. To change only one part, copy its instrument and use the new number there. [TurboSound in PT3 mode](./import-export.md#turbosound-projects) keeps separate lists and orders.

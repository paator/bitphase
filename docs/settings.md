# Settings

## AY envelope pitch dithering

In **Details → AY Module Settings**, turn on **Envelope pitch dithering** to play fractional envelope periods. All AY chips in the project share the switch. Each chip tracks its own rounding error.

A period of 10.25 plays as 10, 10, 10, 11 over four ticks. At 200 Hz, each tick lasts 5 ms. At lower interrupt rates you may hear the individual pitch changes.

With dithering on, the envelope column gains one hex digit after the dot. Move the cursor to that digit in hex or note view and type `0`–`F`. The cursor skips the dot. Each step adds 1/16 to the whole period. For example, `000A.4` means 10.25 and `000A.C` means 10.75. Delete on the fractional digit clears just that part.

The editor shows the nearest sixteenth. More precise values stay in the project until you edit the period. Select or hover over the cell to see the decimal target and the share of ticks spent at each register value before effects. For a held note, a target of 10.25 uses 10 for 75% of ticks and 11 for 25%. A single row can be too short to match those percentages exactly.

Notes use the tuning table period divided by 16, so their fractional parts are multiples of 1/16. Auto-envelope ratios can produce other fractions. Turning on dithering cannot recover fractions already rounded in older projects.

Bitphase saves fractional periods in the project. When you confirm turning dithering off, Bitphase rounds stored periods in every AY pattern to the nearest integer, with a minimum of 1 for positive periods. Turning it back on does not recover the fractions. Undo restores both the setting and the original periods. Enabling PT3 compatibility mode also turns off dithering and rounds fractional periods. The switch is hidden while PT3 mode is active. PT3 export requires whole periods.

# Lua scripts

A script changes many cells at once. Use one for edits that would take a long time by hand, such as a fade over 32 rows, or a random volume for every hi-hat.

<img src="./images/scripts.webp" alt="The Apply Script window" width="400">

## Run a script

1. Select the cells to change in the [pattern editor](./pattern-editor.md).
2. Press `Mod+Shift+S`, or choose **Apply script...** from the **Edit** menu.
3. Double-click a script, or select it and click **Apply**.

One undo takes back the whole change.

**Fade In** and **Fade Out** are built in. They cannot be edited or deleted.

## Your own scripts

| Button     | What it does                                 |
| ---------- | -------------------------------------------- |
| **New**    | Opens the script editor with an empty script |
| **Import** | Reads a script from a `.json` file           |
| **Edit**   | Opens one of your scripts                    |
| **Export** | Writes one script to a `.json` file          |
| **Delete** | Removes one of your scripts                  |

Your scripts are kept in the browser or the desktop app, not in the project. Export the ones you want to keep or share.

The script editor lists the variables and the columns of the current chip next to your code.

## Write a script

Scripts are written in [Lua](https://www.lua.org/manual/5.4/). Bitphase gives the script the selected cells in `rows`, and reads them back when the script ends. This one moves every other row one step louder:

```lua
for i, row in ipairs(rows) do
    if row.rowIndex % 2 == 0 and row.volume > 0 then
        row.volume = math.min(chip.volumeMax, row.volume + 1)
    end
end
```

### Variables

| Variable        | What it holds                                                            |
| --------------- | ------------------------------------------------------------------------ |
| `rows`          | The selected cells, one entry for each channel on each row               |
| `globals`       | One entry for each pattern row, with the columns shared by the whole row |
| `selection`     | `minRow`, `maxRow`, `minCol`, and `maxCol`                               |
| `patternLength` | Number of rows in the pattern                                            |
| `channelCount`  | Number of channels                                                       |
| `chip`          | `type`, `channels`, `volumeMax`, `fields`, `globals`, and `effectFields` |

### Fields of a row

| Field              | Value                                                                 |
| ------------------ | --------------------------------------------------------------------- |
| `row.rowIndex`     | Row number in the pattern, from 0                                     |
| `row.channelIndex` | Channel number, from 0                                                |
| `row.note`         | `"C-4"`, `"---"` for empty, `"OFF"`, `"==="`, `"0-0"`, or `"H-H"`     |
| `row.instrument`   | Instrument number, `0` for empty                                      |
| `row.table`        | Table number, `0` for empty, `-1` for a typed `0`                     |
| `row.volume`       | `0` for empty, `-1` for mute, or a level from `1` to `chip.volumeMax` |
| `row.effect`       | The first effect column, or `nil`                                     |
| `row.effects`      | All effect columns. `row.effects[1]` is the first                     |

A chip adds its own columns, such as `row.envelopeShape` on an AY. Shared columns, such as `envelopeValue` and `noiseValue`, are in `globals`, and also in `row` under the same name. When both change, the value in `row` wins.

An effect is a table with `effect`, `delay`, `parameter`, and an optional `tableIndex`. They match the parts of `AXYZ`: the command, `X`, and `YZ`. `tableIndex` counts from 0, so table 1 is `0`. The commands `A`, `V`, `S`, `Q`, `P`, `E`, `D`, and `J` are stored as their character code, so arpeggio is `string.byte("A")`. Any other command is stored as its hexadecimal value, so slide up is `1`. Set the effect to `nil` to clear it.

### Example

The built-in **Fade In** writes a volume on every row of the selection where the level changes. This is a shorter version that writes all of them:

```lua
local minRow = selection.minRow
local totalRows = selection.maxRow - minRow + 1

for i, row in ipairs(rows) do
    local progress = 1
    if totalRows > 1 then
        progress = (row.rowIndex - minRow) / (totalRows - 1)
    end
    row.volume = math.floor(progress * chip.volumeMax + 0.5)
end
```

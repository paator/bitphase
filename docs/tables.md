# Tables

A table is a short list of semitone offsets that plays on top of a note, one row per tick. A table of `0 4 7` turns one note into a major chord, played so fast that it sounds like one shimmering note. That is the classic chiptune arpeggio, and it saves two channels.

![The table editor with the piano helper](./images/tables.webp)

## Use a table

Write the number of the table in the table column of the [pattern editor](./pattern-editor.md). It starts from its first row and plays on the following notes too, until you write another number. `0` turns it off.

Tables can also feed values to [effects](./effects.md). `S.T1` takes the speed from table 1, and `V1T2` takes vibrato settings from table 2. Each effect reads the same numbers in its own way.

[`5.XY`](./effects.md#_5-table-position) starts the table from a later row.

Some tables to start with:

| Table                        | Sound                                             |
| ---------------------------- | ------------------------------------------------- |
| `0 4 7`                      | Major chord                                       |
| `0 3 7`                      | Minor chord                                       |
| `0 12`                       | Octaves                                           |
| `12 0`, loop on the last row | A click at the start of the note, good for basses |

## The tables panel

Tables are shared by all chips in the project. There can be 35 of them, `1` to `9` and `A` to `Z`.

- **Add** makes a new table. The small icons on each table copy or remove it. The last table cannot be removed.
- **Save** writes the selected table to a `.json` file. **Load** replaces the selected table with one from a file.
- Double-click the number of a table to change it. The patterns follow.
- `Mod`+click a table number in a pattern to open it here.

In [PT3 compatibility mode](./import-export.md#pt3) tables are called **Ornaments**, and each AY has its own 15, `1` to `F`.

## Edit rows

A table has up to 512 rows. Type an offset, or select several rows and press `=` or `-` to move them by a semitone. `Shift++` and `Shift+-` move them by 10.

Click in the **loop** column to choose where the table goes back to after its last row. To play a table once, put the loop on the last row.

With the panel expanded (`Mod+\`), two grids appear beside the offsets, one for the note and one for the octave. Drag across them to draw a melody.

### Additive

With **Additive** on, each row adds to the sum of the rows before it. One row of `1` then climbs by a semitone every tick. Additive tables are not available in PT3 compatibility mode.

## Piano helper

The piano helper builds a table from a chord.

1. Choose the **Root** and the **Musical scale**. With **Restrict to scale** on, only notes of the scale can be picked.
2. Click the keys of the chord.
3. Click **Insert** to write them into the table, from the lowest to the highest.

**Load table** shows the current table on the keys, and **Clear** lets go of all of them.

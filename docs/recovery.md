# Saving and recovery

**File → Save** (`Ctrl+S` or `⌘S`) gives you a project you can reopen on another device. In a browser, check your downloads for the new `.btp` file. On desktop, choose a destination each time you save.

## Which copy do I need?

| What happened                   | What to use                                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| A recent edit went wrong        | Pause playback. Use `Mod+Z` to undo or `Mod+Y` to redo.                                                    |
| You closed the app              | Open it again in the same browser profile or desktop app. Bitphase tries to load the latest local session. |
| You want yesterday’s version    | Use **File → Open** and choose a separately saved `.btp`. The session backup only tracks the latest state. |
| You’re moving to another device | Transfer the `.btp`. Export any custom themes or user scripts you also need from their own panels.         |

The session backup lives in local app storage (IndexedDB). Clearing site data can remove it. Saving a session does not update a file you previously downloaded. Keep named copies before major changes, especially before [converting to PT3](./import-export.md#pt3).

## If the last session won’t open

1. At **Couldn’t restore the last session**, try **Retry** first.
2. If you need to keep working, choose **Start with a new project**. Bitphase keeps the failed backup separately before starting fresh.
3. Save any new work to a file. Choose **File → Recover Previous Session** to try opening that preserved backup.
4. If it opens, save the recovered project under a distinct name. If it still can’t be read, open your last saved `.btp`.

**Recover Previous Session** is for a failed startup. It won’t take you back through every project you’ve opened.

## Before changing compatibility or pitch

Turning off AY envelope pitch dithering rounds the stored periods. Undo restores the fractions, but turning the switch back on doesn’t. Turning off PT3 compatibility also leaves converted data in place. Save the original first so you can compare both versions later.

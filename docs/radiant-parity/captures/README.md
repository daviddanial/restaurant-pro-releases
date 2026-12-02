# RadiAnt 2026.1 capture archive

Reference captures from the TeleRad RadiAnt parity work, 26–28 November 2026.
These are UI evidence packages for comparing RadiAnt 2026.1 against the TeleRad
viewer; they are not application source.

## Included

Synthetic-only studies (`ANONYMOUS …` / `TEST-…` identifiers):

- `capture-00-20261126.zip` — first launch and main window
- `capture-01-20261126.zip` — toolbars, menus and keyboard map
- `capture-02-20261126.zip` and `capture-02b-20261126.zip` — series sync
- `capture-03-20261126.zip` and `capture-03-20261126-main-images.zip` — DICOM tags
- `capture-04-20261126.zip` and `capture-04b-20261126.zip` — panels, layouts, mouse
- `capture-05-20261126.zip` and `capture-05b-20261127.zip` — window/level and keys
- `capture-06-20261126.zip` and `capture-06b-20261127.zip` — MPR and 3D entry points
- `capture-07-20261127.zip` through `capture-07h-20261128.zip` — split screen,
  series sync, rail click, prior studies and final split checks

Every package contains its PNGs, `REPORT.md` and `README.md`.

## Deliberately excluded

The following packages were produced from **anonymised real CT/MRI** studies.
They remain on the private VPS and are not published here:

- `capture-06b-real-20261127.zip`
- `capture-08-20261128.zip`
- `capture-08b-20261128.zip`
- `capture-08c-20261128.zip`
- `capture-08d-20261128.zip`

The included packages are synthetic-only; their reports document the privacy
check and state that no real patient identifiers are present.

## Source app

RadiAnt DICOM Viewer 2026.1 (32-bit) under Wine 9.0 on Ubuntu 24.04.5,
1440×900 virtual display.

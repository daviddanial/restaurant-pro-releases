# RadiAnt parity — verified notes per Trello card

Findings from side-by-side tests: RadiAnt DICOM Viewer 2026.1 (64-bit, Wine on Ubuntu) and Telerad,
same study (anonymised P04, liver triphase CT). Only what was observed is written here.

## Card 01 / 1.1 — Edit measurements menu (done, FR-VW-015)

RadiAnt 2026.1, observed 2026-11-27:

- *Measurements and tools ▾* lists Length L, Ellipse E, Rectangle U, Closed polygon G, Open polygon O,
  Angle A, Cobb angle C, Deviation D, Arrow Y, Pencil P, 3D Cursor Q, then Edit measurements ›,
  Advanced tools ›, Calculations ›, Image filters ›.
- *Edit measurements ›* entries and keys match the card exactly. RadiAnt shows every entry enabled even
  with nothing selected; Telerad greys entries that cannot apply (decision 2026-11-27).
- Ctrl+Del, Ctrl+Shift+Del: delete at once, no confirmation, no message.
- Right-click on an ellipse: no menu; the outline turns yellow while under the pointer.
- Selected measurement: outline stays **green**, label box dark red, red `+` handles. Yellow = under the
  pointer, not "selected" (the card said yellow).

Real-keyboard test in Chrome 154 / Ubuntu (2026-11-27):

| Key | Reaches the page | Browser default | Telerad |
|---|---|---|---|
| Ctrl+Shift++ / Ctrl+Shift+- | yes | blocked, no page zoom | font size |
| Ctrl+Del, Shift+Del | yes | none | delete + Undo toast |
| Ctrl+Shift+Del | yes | blocked, no "Clear browsing data" | delete series + Undo toast |
| Ctrl+Shift+C | yes | **opens DevTools even when closed**; a page `preventDefault` stops it | not taken yet (Copy all, card 1.4) |

Edge and Firefox: not tested yet.

## Card 1.2 — Duplicate in all images of the series (Shift+Alt+D)

**Gap to fix in this card: ellipse partly outside the image shows no values in Telerad.**

- RadiAnt (delayed phase, ellipse past the left image edge): label
  `Mean=-635.02 SD=511.02 / Max=937 Min=-1042 / Area=20.93 cm² (8025 px)` — statistics over the part
  inside the image only (full ellipse ≈ 9,900 px, inside part ≈ 7,900 px, RadiAnt counted 8,025).
- Telerad (arterial phase, image 56, same situation): outline only, **no label, no values**.
- Cause: Cornerstone `EllipticalROITool` (tools 5.6.12, `_calculateCachedStats`, ~line 526) skips the whole
  calculation when any corner of the ellipse's bounding box is outside the image.
- Why it matters here: duplicating an ROI to every slice can put copies partly outside slices with a
  different field of view; those copies would show nothing. The card's edge case already expects
  "kept; stats over the inside part".
- Plan: compute ellipse statistics over the inside pixels in `roiStats.ts` (already planned in this card for
  unloaded slices) and use it for the label when Cornerstone returns no stats. Test: ellipse half outside
  the image → values equal RadiAnt's on the same slice (±0.1 HU), pixel count = inside pixels.

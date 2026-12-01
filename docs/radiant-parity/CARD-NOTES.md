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

**Gap to fix in this card: ellipse partly outside the image shows no values in Telerad.** — **FIXED 2026-11-28** (see below).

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

## Card 00 — Shortcut map (done, FR-VW-020)

RadiAnt 2026.1, observed 2026-11-27 (P04):

- **Card text was wrong on rotation:** RadiAnt's Transformations ▾ reads *Rotate 90° CCW Ctrl+[*, *Rotate 90° CW
  Ctrl+]* (HUD `R: 90° CCW` after Ctrl+[, spine moves right). Then *Rotate 180°* (no key), *Flip horizontal
  Ctrl+Shift+[*, *Flip vertical Ctrl+Shift+]*, *Clear transformations Ctrl+Shift+\*. Flip H then V shows `R: 180°`.
- **Card text was wrong on Fit:** Zoom ▾ has *Fill viewport Ctrl+0*, then 100/200/400/800 % on Ctrl+1–4,
  Zoom in Ctrl++, Zoom out Ctrl+-.
- ←/→ = previous/next series, stopping at the first/last; Home/End = first/last series; Page Up/Down =
  10 images, wrapping (from image 10, Page Up → 239). Returning to a series shows the image last seen there.
- M = Pan image, B = Browse series. Browse drag: down = forward, sideways = nothing; RadiAnt accelerates
  (10 px → 2 images, 100 px → 30, 200 px → 80). Telerad: fixed 1 image / 4 px — **acceleration left for card 4.2**.
- Print ▾: *Print Ctrl+P*, *Print all Ctrl+Shift+P*. Online help ▾: *Online help F1*, *About RadiAnt Ctrl+F1*,
  *Customize keyboard* (later).

Telerad decisions: plain `[ ] + - 0 R I K H` kept as extras (no RadiAnt conflict found; 0 moves when W/L
presets take it). HUD zoom now shows true magnification (screen px per image px), so Fit reads e.g. 136 %.

Real keyboard, Chrome 154 / Ubuntu: Ctrl+1–4, Ctrl+0, Ctrl+-, Ctrl++ reach the viewer (no tab switch, no page
zoom); Ctrl+P opens Telerad's print preview, not Chrome's print dialog; F1 opens the cheat sheet.
Fixed along the way: Esc did not close Print preview / Share dialog (viewer Esc handler swallowed it) — pre-existing.

## Cards 2.1–2.4 — Series synchronization (done, FR-VW-021)

RadiAnt 2026.1, observed 2026-11-27 (P04 liver triphase, 1×2):

- Menu `Toggle series synchronization [Auto] F5` · ✓ slice · ✓ zoom & pan · ☐ window; chain icon with green A.
  F5: [Disabled] (all options greyed, ticks hidden, broken chain) → [Manual] (red M; *slice position*
  **greyed but ticked** — the capture-02 report said all active; wrong) → [Auto]. Options kept through F5.
- Auto: Art ↔ Vein follow both ways by position (131 ↔ 134). A newly loaded series is not aligned until the
  next scroll. Axial ↔ sagittal reformat: neither moves (RadiAnt draws a cross-reference line instead — later card).
- Manual: **both ways**, offset kept (137/147 → 138/148 → 141/151; right +3 → left +3). The card's idea of
  "correct the prior by scrolling it alone" does not match RadiAnt; to change the offset use [Disabled], then F5.
- Zoom & pan follow in parallel panes; a zoom on the sagittal did not reach the axial.
- Window (when ticked): keys 7/2 and F11 reach the other CT pane (its HUD shows values without the preset
  name); it **also reaches a non-parallel CT pane** (axial → sagittal) while the control shows a greyed
  [Disabled] — RadiAnt greys the whole control when no two panes can be slice-linked.
- Rotate (Ctrl+[) stays on the active pane.

Telerad: FrameOfReferenceUID is not stored yet (card 1.6), so "same study" is used. Compare (current | prior)
switches to Manual after aligning the prior by relative position and restores the mode when closed.
Real-key F5, Chrome 154 / Ubuntu: cycles Auto → Disabled → Manual → Auto and never reloads the page (with Compare
open, Auto shows as [Disabled] because current and prior cannot be linked, as in RadiAnt). Not tested: 2×2 with mixed orientations on a
throttled network ("Slow 4G").

## Cards 5.1, 5.3, 5.4 — Window presets, W/L menu, Custom window (done, FR-VW-022). 5.5 skipped.

RadiAnt 2026.1, observed 2026-11-27 (P04 CT, P13 MR):

- *Adjust image window* ▾: **Default window 0** (capture said "Default"), Full dynamic 1, ─, CT Abdomen 2 … CT Lungs 7,
  ─, Negative F11, ─, Custom window Ctrl+F11. MR: `[20/40] 2` … `[2560/5120] 9`.
- HUD: `WL: 60 WW: 400 [CT Abdomen]`, `[D]`, `[F]`, ` N`; label gone after a W/L drag; MR presets show no name.
  Keys 8/9 on CT: no change. Full dynamic on P04 image 72: `-3243 / 9899 [F]` (Telerad: same).
- Custom window: Adjust WL/WW | Min/Max (40/80 ↔ **Minimum 0 / Maximum 80**, labels "Minimum value"/"Maximum value"),
  6 decimals, SUVbw greyed on CT. Presets: **Name** = this modality's user presets only; **Shortcut** = 2–9; the
  empty field next to **Add** takes the new name (the capture typed into Name, which is why its Add never worked).
- User presets: per modality, kept after restart, shown in the menu after the built-ins. A user preset on a built-in's
  key replaces it (Liver on 2 removed CT Abdomen); deleting it leaves the key **empty** in RadiAnt.

Telerad decisions (2026-11-27): deleting such a preset brings the built-in back; preset chips hidden by default
("Show preset buttons" in the menu); PET and other modalities: Default, Full dynamic and user presets only (no PET test
data); user presets kept in the browser like RadiAnt keeps them per computer. **Card 5.5 (server-side and
hospital-wide presets) skipped** — needs an architecture decision (radiologists have no hospital tenant).
Telerad extra: "Save current window as preset…" in the menu opens Custom window with Presets shown.

Seen while testing (existing behaviour, not changed): an expired login shows "Forbidden" on the study page instead
of returning to the login page.
Real keyboard, Chrome 154 / Ubuntu: F11 toggles Negative (no full screen), Ctrl+F11 opens Custom window, 0/1/2/5 apply
Default / Full dynamic / CT Abdomen / CT Brain; every key's browser default is blocked.

## Card 00 — Toolbar icons (done, FR-VW-023)

RadiAnt 2026.1 (capture 00 + checked 2026-11-28): 20 icon buttons, no text, in five groups; tooltips "Name (key)".
**Measurements and tools shows the last-used tool's icon** (verified: ellipse after E, angle after A, ruler after L).
Browse ▾ writes keys as "Up", "Down", "Left", "Right", "Page up", "Page down" (Telerad menus now use the same words).

Telerad: one icon row in RadiAnt's order (icons from the card's icon pack, `frontend/src/icons`): Worklist (F8, new),
Export images (Ctrl+E, new), Print │ Split screen ▾ (layouts + Full screen F, new), Sync │ Browse ▾, Adjust image window ▾,
Pan, Zoom ▾, Measurements ▾ │ Transformations ▾ (+ Reset view R), Cine (multi-frame) │ Key image, counter │ MPR │ Help ▾
(Online help, Keyboard shortcuts, Show button labels) … Full screen. Top strip keeps patient info, Compare, Share, Report.
Not shown (no Telerad feature): Open folder, PACS, Annotations (card 3.4), 3D button, Fusion, Subtraction.
Not done from the card: the ⋯ overflow menu under 900 px (the row wraps instead), Lighthouse score, hallway test with a
RadiAnt user. The icon pack's comments swap the rotate keys; keys come from viewerShortcuts.ts.
Real keyboard, Chrome 154 / Ubuntu: F8 opens the worklist, Ctrl+E opens Export (Chrome's Ctrl+E blocked), F turns full
screen on and off (reported by the page; not visible while the browser is remote-controlled for testing — confirm by
hand). Fixed: Esc did not close the Export menu (the viewer's Esc handler swallowed it).

## Cards 04 / 4.1 / 4.2 + "Assign on the fly + glyph" — Mouse buttons (done, FR-VW-024)

RadiAnt 2026.1, observed 2026-11-28 (P04):

- Defaults: Browse yellow (left), Adjust window green (middle), Zoom pink (right), Pan blue (Shift+left),
  Measurements purple (Alt+left). Right-click Pan → Pan pink + blue, Zoom loses pink; middle-click Zoom → Zoom
  green, Window loses green and shows **no glyph** at all.
- **Not kept after a restart** — every glyph is back to the defaults (the spec assumed per-user saving).
- Shift+left-drag pans (image number and window unchanged); Ctrl+left-drag changes the window (90/190 → 70/220);
  Alt+left-drag with Length draws a measurement. Ubuntu did not take Alt+drag for moving the window.
- Browse drag speeds up: 10 / 100 / 200 px in about 0.4 s moved 2 / 30 / 80 images (carried from card 00).

Telerad decision (2026-11-28, option 1): RadiAnt defaults for everyone, changes kept for the browser session, Help ▾ →
"Reset mouse buttons". Bindings are shared by all panes. Browse speed: 0.2 + 0.0004 × (px/s) images per pixel.
A right-drag no longer ends in the measurement right-click menu.
Real mouse, Chrome 154 / Ubuntu: Browse drags of 10 / 100 / 200 px → 2 / 28 / 75 images (RadiAnt 2 / 30 / 80 with the same
drags); Ctrl+left-drag changes the window; Shift+left-drag pans; Alt+left-drag draws Length (window did not move);
right-click on the Pan icon moves "right" from Zoom to Pan with no browser menu, then right-drag pans.
Fixed: on Linux Chrome fires contextmenu on right-button *press*, so a right-drag ended in the measurement menu — the
menu now waits for the release and opens only without movement. Also fixed (from the toolbar change, dev-only under
StrictMode): the Export menu opened by itself on page load and paused the viewer's keys.

## Card 1.4 — Copy selected / Copy all / Paste (done, FR-VW-018)

RadiAnt 2026.1, observed 2026-11-28 (P04): Copy all on image 51 (two ellipses) → Paste on image 56 puts both at the same
place with their own values; **pasting twice makes two copies** (dragging one away leaves the other). Paste in another
panel goes onto the slice that panel shows (Vein at image 1, no jump). Paste into the **sagittal reformat also works, by
pixel position** (the spec's "skip shapes on non-parallel planes" is for Duplicate, not Paste).

Telerad: same behaviour, tested in the browser (image 60 copies saved; Vein; sagittal by pixel position, area changes
with pixel size as in RadiAnt). Ctrl+Shift+C is always taken by the viewer (blocks the DevTools inspector).

**Gap for the user to decide:** in Telerad Esc deleted the selected measurement(s); in RadiAnt Esc only deselects.
— **Decided and FIXED 2026-11-28** (see "Esc in the viewer" below).

## Card 1.3 — Duplicate in other panels (done, FR-VW-017)

RadiAnt 2026.1, observed 2026-11-28 (P04, 1×2): Ctrl+Shift+D copies the selected ellipse onto the slice the other panel
shows (Vein at image 1), same in-plane position, own values, no message. **Into a non-parallel reformat (sag Radial) it
also copies, by pixel position** (area 5.6 → 18.4 cm² because the pixels are larger) — this was "not confirmed" in the
spec, whose placeholder rule (skip shapes) is therefore not used. Duplicate = Paste of the selection into every other pane.

Telerad: same, tested in the browser (Vein copy 35.42 cm² like the source; sagittal by pixel position 45.25 cm²; both
saved); greyed in 1×1 ("Needs two or more panels"). Spec extras not built (not RadiAnt): level-difference toast,
FoR warning outline, groupId/batch save (card 1.6).

### Card 1.2 — done (FR-VW-016), 2026-11-28

- Partial ellipse fixed: `cornerstone/partialEllipseTool.ts` clamps the stats box to the image and reports the inside
  area (inside pixels × pixel size), like RadiAnt (P04 image 56: `Area=71.08 cm² (25223 px)` where nothing showed before).
- Shift+Alt+D on P04 image 101: 238 copies placed in 14 ms, no message (RadiAnt); copies on 102 / 142 show their own
  values (63.19 / 19.81 HU). All 239 saved (one request each — card 1.6's batch endpoint was skipped); values are stored
  when a copy's slice is first shown; the report shows one line "…(image 101); copied to 238 other images of the series".
- Ctrl+Shift+Del on the series removed 244 measurements in one action and the server rows after the Undo window.
- Spec extras not built: ">1000 images asks first", "re-duplicate replaces the group", retry toast (not RadiAnt).

## Cards 3 / 3.3–3.4 — DICOM tags + Annotations ▾ (done, FR-VW-025, FR-VW-026), 2026-11-28

RadiAnt 2026.1 on P04 (Liver_Art image 51) — corrections to Prompt 03 (we followed RadiAnt):
- **Esc closes** the tag window (from the list and from Find text...). Spec said it does not.
- Copy selected item / Copy all items give **dcmdump-style text**, not TSV:
  `(0002,0016) AE PACSCONNECTOR<pad to 47>   # 1, 14 Source Application Entity Title`; 3 spaces per nesting level;
  Copy all ends with a newline. Copy value = value only.
- Binary values are **bytes** (`00 01`, `FF D8 FF F7 ...`, 32 bytes then `...`), not hex words of 64 bytes.
- Item rows with undefined length show **`Undefined`**; SQ / Pixel Data rows show `0`. Sequences end with a
  **Sequence Delimitation Item `(FFFE,E0DD)`** row (missing in the spec). Compressed pixel data = offset-table Item
  + one Item per fragment.
- FD values as printf `%.17g` (`0.59999999999999998`, `1581.175`). FL not seen in a file yet (same format assumed).
- Find text... matches rows on their own (no parent rows kept). Enter clears.
- Set color list: Default · Grey · Yellow · Orange · Red · Purple · Blue · Green. Pinned rows are grey, stay pinned for
  other images; the menu then says **Unpin**.
- Shift+F12 also masks the **institution** (overlay) and the pane title; Telerad's HUD has no patient lines, so it masks
  the study header (name, MRN, accession).

Telerad result: Copy all on the same image is **byte-identical** to RadiAnt's (122 lines). Spec extras not built
(not RadiAnt): audit event, masking inside the tag window, ↻ Current image button. Cross reference lines and Hide DICOM
overlay entries wait for their own cards.

## Esc in the viewer (bug fix, FR-VW-003 amended), 2026-11-28

RadiAnt 2026.1 on P04 (selected = red outline, not selected = green; check with the pointer away, yellow = hover):
- Esc during a drawing cancels it; releasing the mouse afterwards draws nothing.
- Esc with a selected measurement **deselects** it.
- Esc with nothing selected does **nothing** (the last measurement stays). A just-drawn measurement is not selected.
- Esc never deletes; Del deletes the selection.

Telerad before: Esc deleted the selection (all panes), and with nothing selected deleted the last measurement of the
active tool. After: cancel drawing → else deselect, never delete. Browser, real keys: Esc on a selected ellipse →
deselected, both ellipses kept, no Undo message; Esc twice with nothing selected → nothing removed; Del still deletes.

## Card 1.5 — Generate time-intensity curve (done, FR-VW-027, option A), 2026-11-28

RadiAnt 2026.1 on P04 (the spec's "capture 01b" layout was unknown; observed now):
- With an ellipse on fewer than two **panels'** series → Error box, text exactly as the spec. Ellipses on series that are
  not shown in a panel do not count (4 series in one pane → still the error).
- Otherwise "Time-Intensity Curve Tool": "Please select series for curve generation (hold CTRL key and click left mouse
  button to change selection)", columns Number · Time · Modality · Series description · Patient, all selected, OK / Cancel.
  Listed: the panels' series with an ellipse on the image shown (Art at image 51 with its ellipse → listed).
  Time = acquisition time of that image (NC "3/15/2026 11:10:46 AM").
- OK creates a **new series "Time-intensity curve" (Se 10001, 3 images) in an extra panel** (1×2 → 1×3):
  image 1 = chart: x = time (NC → Delay 465 s), y = % change, yellow 0 % line with end tick, green line; under each
  point No. / Tm / Val / % ("2 / 0s / -821.3 / 0.0%", "10 / 465s / -620.2 / -24.5%", % = (v − v0)/v0 × 100);
  images 2..n = each source image with its ellipse, labelled "Se: 2, Im: 1".

Telerad (decision 2026-11-28, option A — no virtual series / layout change): same error, same picker, the same pages in a
floating window (Im: k/n, ↑/↓ / wheel, Esc closes). Browser, P04 Art + NC image 1: picker times match RadiAnt
(NC 11:10:46 AM); curve labels 2/4, 0s/64s, -312.7/-755.9, 0.0%/141.7%; snapshots "Se: 2, Im: 1", "Se: 4, Im: 1";
real keys Ctrl+Shift+E, Enter, ↓, Esc. Not built (spec extras, not RadiAnt): across-slices / across-phases tables, Copy
table, Insert in report, adrenal washout. Unverified: how RadiAnt picks among several ellipses on one image (Telerad:
selected first, else the first drawn).

## Bug 01 — Flip horizontal could not be undone (fixed), 2026-11-29

RadiAnt 2026.1 (P04 NC): Flip horizontal mirrors the image ("F: H", R/L letters swap); again → original. (R is not a reset
key in RadiAnt; Telerad's R "Reset view" is a Telerad extra and must un-mirror.)

Telerad before: 2nd Flip cleared "F: H" but the image **stayed mirrored**; Reset / Clear transformations the same. Cause:
Cornerstone 5.6 `flip({ flipHorizontal: false })` (and `setViewPresentation({ flipHorizontal: false })`) is ignored.
Fix: `cornerstone/flips.ts` toggles only when the wanted state differs; the HUD reads the real state back.
Browser (sag radial): flip / flip back / flip + R / V+H = "R: 180°" + Ctrl+Shift+\ / menu twice → all correct.
The card's "orientation letters swap" does not apply: Telerad's HUD has no orientation letters yet.

## Bug B — HU probe values could not be deleted (fixed), 2026-11-29

RadiAnt 2026.1 has no HU probe (Telerad extra); reference = its other measurements: clicking a measurement's **label**
selects it (outline turns red), Del deletes.

Telerad before (real mouse, Vein image 101): a click exactly on the ~6 px probe mark selected it, but a click on its value
label did nothing, so in practice probes "could not be selected" and Del / the Delete button / right-click did not reach
them. Label drift was **not** reproduced: after flip and zoom each label stayed 54 px right of its mark; a mark without a
label is a probe outside the image (no value), correct. Fix: `StackProbeTool.isPointNearTool` also counts the label box.
After: click on label → selected (yellow), real Del → mark and label gone; right-click on label → menu → Delete selected;
server rows removed. Not built (not RadiAnt): "Delete all HU points" entry (Ctrl+Del Delete all in current image exists).

## Bug 02 — DICOM export always failed (HTTP 500); some measurement saves failed (fixed), 2026-11-29

Not a RadiAnt feature: plain bugs. The card's patch (written against an older `studyAnnotations.ts`) was used as a guide;
the changes were made by hand on current code.

- Export: reproduced `POST /api/studies/<id>/export` → 500 "Unexpected error"; log
  `IllegalStateException: Transaction synchronization is not active`. `@Transactional` sat on the static helper
  `requireCloudCopies` instead of `start()`. Moved back. `ExportServiceTransactionTest` fails on the old code, passes now.
  After: 202, job DONE 994/994, zip downloaded (994 entries); viewer Export → DICOM → "Download started".
- Measurement saves: reproduced with 3 simultaneous first PUTs of one new measurement → 200, 500, 500 (duplicate key).
  Server retries once as an update (`StudyAnnotationControllerTest`); browser runs saves/deletes of one measurement one
  after another (`measurementSaveOrder.test.ts`). After: 5 simultaneous PUTs → all 200.
- Backend suite 172/172, frontend 201/201.

## Card "Back to the default window with one key (0 / 1)" — already done (W/L card, FR-VW-020), verified 2026-11-29

RadiAnt check from the W/L card: Default window 0, Full dynamic 1; P04 image 72 Full dynamic `-3243 / 9899 [F]` in both.
This card's outcomes, browser 2026-11-29:
- CT (P04 Art im 1): 2 → `60/400 [CT Abdomen]`; 0 → `90/190 [D]` (header window, same as RadiAnt); 1 → `-3326/9733 [F]`;
  0 → `[D]`; Numpad 0/1 the same; zoom 147 % and image 1/239 never change; 1 typed in a text field → no window change.
- MR (MRI-PEDI BRAIN, 3-Plane Localizer): 0 → `1426/2853 [D]`; 1 → `2290.5/4582 [F]`.
- Two header windows → the first (dicom-image-loader createImage uses `windowCenter[0]`); no header window → the loader
  computes the window from the pixel range, so 0 and 1 match.
Not built (not RadiAnt): "Settings → Keyboard: Default window key" option.

## Card 6 — Panel header, ☐ maximise, × close, Ctrl+F4 / Shift+F4 (+ header details) (done, FR-VW-029), 2026-11-29

RadiAnt 2026.1 on P04 (2×2 NC / Art / Vein / Delay):
- Header `ANON P04 - 3/15/2026 11:10:47 AM - Liver_NC 2.00 Br40 S5 ax` + ☐ ×; active **dark red**, others grey; 1×1 →
  **× only**; empty panel → no text, ☐ × only. The time is fixed per series: the acquisition time of the image shown
  when the series opened (Art im 1 11:11:49.74 → "11:11:49"; NC opened at im 34 → "11:10:47"); scrolling does not change it.
- ☐ → panel fills the image area; the button becomes restore (two squares); restore → 2×2 exactly as before.
- × on top-right of 2×2 → **3 panels side by side** (not "2 on top + 1 wide" as the card said); Ctrl+F4 on the active →
  2 side by side; Shift+F4 → black area, no headers; rail click → 1×1. Double-click on an image → maximise.
- Loading % in the header: not seen (local files load instantly); not built — Telerad keeps its "Loaded n / m" bar.

Telerad: as above (browser, synthetic keys and clicks): headers identical in text, ☐ / restore keep zoom (112 % → 112 %,
others unchanged), double-click maximise / restore, × → 1×3 with the active panel kept, Ctrl+F4 → 1×2 with the panel
now in its place active, Shift+F4 → empty, rail → 1×1 with × only, Shift+F12 → `***` in the header. Real Ctrl+F4 not
sent: Chrome on Linux closes the tab (browser-reserved); × and Split screen ▾ › Close active panel work.

Bug found and fixed along the way (pre-existing, card 7.1's symptom): in a 2×2 two panes went **black**
("WebGL context lost"): every pane has its own rendering engine and Cornerstone gave each 7 WebGL contexts. Now 1 per
engine (`initCornerstone.ts`; Cornerstone does the same on mobile): 2×2 with 4 series, 0 contexts lost. The 5×5 grid
(card 7.1) still needs the shared engine.

## Card 7 — Series rail to panels: click, drag, Ctrl+click, tooltip (done, FR-VW-030), 2026-11-29

RadiAnt 2026.1 on P04:
- Tooltip (5 lines + hint): `ANON P04` / `Liver_Triphase_SPH(Adult)` / `Liver_Art 2.00 Br40 S5 ax` / `3/15/2026 11:19:52 AM`
  (= SeriesDate/SeriesTime, not the header's acquisition time) / blank / `Hold down Ctrl key and click image to open
  series in new panel.`
- Ctrl+click from 1×1: 1×2 → 3 side by side → 2×2 → **3 on top + 2 (wider) below**; the new panel shows the series.
- Drag NC onto the bottom panel: it shows NC and becomes active (red header).

Telerad: the same (browser): Ctrl+click 1×1 → 1×2 → 1×3 → 2×2 → 3+2 → 3×2, new panel active; all 6 render (one WebGL
context per engine, see card 6); a 7th Ctrl+click fills the active panel (Telerad caps at 6 panels; RadiAnt goes on to
5 × 5 — card 7.1). Tooltip identical (Vein `3/15/2026 11:21:12 AM` = SeriesTime 112112). Drag NC onto panel 2: dashed
outline while over, then NC there and active. × from 6 → 3+2, Ctrl+F4 → 2×2. Drag tested with synthetic drag events
(TeleRad tab not in front for a real-mouse drag). Not in this card: prior study series in any panel / rail grouped by study
(Compare model — architecture).

## Card 7 — Split screen ▾ menu: view toggles (done, FR-VW-031), 2026-11-29

RadiAnt 2026.1 (P04): Split screen ▾ = Open multiple series F4 · Split series Ctrl+F5 │ Close active panel Ctrl+F4 ·
Close all panels Shift+F4 │ ✓ Series preview bar Ctrl+Alt+F2 · ✓ Toolbar and statusbar Ctrl+Alt+F3 │ Full screen mode F ·
Distraction free mode Shift+Alt+Enter (as the card).
- Series preview bar off → rail gone, panels wider. Toolbar and statusbar off → toolbar and status line gone; pointing at
  the top edge shows nothing and right-click has no entry, so the way back is Ctrl+Alt+F3 / the menu (hidden).
- Distraction free → only images + overlay text (no rail, toolbar, status line, panel headers), borderless over the
  screen. **Esc does not leave it**; Shift+Alt+Enter does.
- After a restart RadiAnt shows rail and toolbar again: **not remembered** (the card expected the rail to stay hidden).
- Ctrl+Alt+F2 / F3 were NOT sent to the test machine (Linux switches to a text console on them).

Telerad: menu in RadiAnt order (layouts, Close panel entries, the two toggles with ticks, Full screen, Distraction free;
F4 / Ctrl+F5 not listed until built). Browser: rail off → panes 1610 → 1850 px, tick follows; toolbar off → "Show toolbar"
strip at the top edge (Telerad extra: on Linux Ctrl+Alt+F3 never reaches the browser) brings it back; Distraction free
hides app bar, patient strip, toolbar, rail and panel headers; Shift+Alt+Enter restores all. A browser always leaves
full screen on Esc, so Telerad also leaves distraction free then. Not remembered across reloads (as RadiAnt).
Real Shift+Alt+Enter (and so real full screen) not tested: TeleRad tab not in front.
Open multiple series (F4) and Split series (Ctrl+F5): built later, see the section of 2026-11-30 below.

## Card 8.1 — Irregular slice interval warning (done, FR-VW-028), 2026-11-29

RadiAnt 2026.1, test series built from P04 Liver_NC (2.0 mm) with new series/SOP UIDs (scratchpad, uploaded to P04 as
"Liver_NC GAP TEST" and "Liver_NC GAP2_5 TEST"). 3D MPR (F2):

| Largest gap | ×median | RadiAnt |
|---|---|---|
| 3.0 mm (one slice moved 1 mm: gaps 3 + 1) | 1.5 | no warning |
| 4.0 mm (one slice missing) | 2 | no warning |
| 5.0 mm | 2.5 | **Warning** |
| 6.0 mm (2 missing) / 12.0 mm (5 missing) | 3 / 6 | **Warning** |

Dialog: title "RadiAnt DICOM Viewer", heading **Warning**, "The slice interval is not regular. The distortion in
presentation and measurements may be present.", [Close]; shown over the opened 3D MPR window, every time it is opened;
**3D VR (F3) shows the same warning**. After Close: **no badge** in the panes.

Telerad: same rule (largest gap > 2 × median, along the slice normal), `sliceInterval.ts`; warning when MPR opens (our
VR is MPR's 4th pane), once per opening. Browser: GAP2_5 → warning, Close → MPR stays; VR/MIP toggles → no repeat; GAP (one
missing) and normal NC → none; reopen GAP2_5 → warning again. Not built (not RadiAnt): amber badge with min/median/max,
"— irregular slice interval" suffix in the report.

## Card 8.3 — The nine 3D presets with RadiAnt's window values (done, FR-VW-032), 2026-11-29

RadiAnt 2026.1, 3D VR (F3) on P04 Liver_Art, toolbar "3D presets": Angio · Airways · Bones and skin 1 · Bones and skin 2 ·
Bones and skin 3 · Bones B/W · Skin B/W · MIP B/W · MIP B/W Inverse (as the card). Opens with Angio, front view.
Every preset's overlay matched the card: VR 287/332, −538/409, 79/1642, −50/1220, 275/2350, 800/1200, −50/1500;
MIP 350/700 ×2 (label MIP; Inverse dark on white). Looks: beige/brown + red (Angio), see-through cyan (Airways),
white-teal bone + faint skin (B&S1), green (B&S2), magenta/red with blue edges (B&S3), grey bone, grey skin surface,
white MIP on black, black MIP on white.

Telerad (MPR 4th pane, VR): the three Cornerstone buttons are replaced by a "3D presets" list with the nine names in
RadiAnt order (CT and MR). VR presets are custom colour/opacity curves around each window (`vrPresets.ts`), Angio by
default; the pane label reads e.g. `VR · Airways · WL: -538 WW: 409` / `MIP · MIP B/W · WL: 350 WW: 700`. Browser:
all nine shown with the expected colours. Two fixes found while testing: the 3D view looked from behind (Skin B/W
showed the CT table) → it now opens from the front; Cornerstone's free-rotating 3D view does not render MIP → the two
MIP presets use a whole-body front MIP projection (window 350/700, Inverse inverted on white), not rotatable (RadiAnt's
are). Colours are an approximation of RadiAnt's look, not identical.

## Card 7 (prior half) — Prior study series in any panel, rail grouped by study (done, FR-VW-033), 2026-11-30

Approved 2026-11-30 as an exception to the no-architecture rule, built like RadiAnt. RadiAnt 2026.1 checked with
P07 current (8/10/2026) and P07 prior (6/11/2026, "MOCK PRIOR") opened together:

- Series bar: "ANON P07", then per study (older first) "6/11/2026 2:42:22 PM" (StudyDate + StudyTime), the study
  description, "CT: 3 series", then its thumbnails. Same blocks with one study. Clicking a study block does nothing.
- Any series of either study goes into any panel: click → active panel, drag → that panel, Ctrl+click → new panel
  (opens at image 1, becomes active). Header "ANON P07 - 6/11/2026 2:43:26 PM - Brain_NC 2.00 Hr40 S5 ax".
- Tooltip on a prior thumbnail: patient, the prior's description, series, the prior's series date/time, Ctrl hint.
- F5 with current | prior: Disabled ↔ Manual only; Manual moves both by the same number of images (1 → 21).
- Measurements: ellipses on the prior work exactly as on the current; RadiAnt keeps none after a restart (either
  study). Copy all (Ctrl+Shift+C) on the current, Ctrl+V on prior image 6 → pasted there, values recalculated.
- MPR from the active prior panel → "3D MPR - ANON P07 - 6/11/2026 … Brain_NC 2.00".
- Time-intensity with an ellipse on current and prior: both listed, prior first (time order), both selected.

Decision (user, option A): the prior behaves like the current in Telerad, so its measurements and key images are
saved with the prior study.

Telerad before: Compare was a fixed 1×2 (current | prior) with the layout menu locked; prior series only went to the
right pane; the rail had "Current · date" and "Prior · date" sections; F5 went Manual → Disabled → Disabled → Manual.

Telerad now: panels remember their study (`ViewportSlot.studyId`). Rail grouped by study as RadiAnt (study date/time
read from the image header). Click, drag and Ctrl+click take series of either study; every layout, close/maximise
and Shift+F4 work with mixed studies; ←/→ step inside the panel's study. Measurements, paste and key images on a
prior panel save to the prior; export, print, DICOM tags, time-intensity and MPR follow the active panel's study.
Compare stays as a Telerad shortcut: it fills current | prior (prior on the matching series, aligned once) and turns
sync to Manual; Compare Off removes the prior from the rail and closes its panels. The prior is no longer re-matched
each time the left series changes (RadiAnt does not do that either). F5 goes to the next mode that can link the panes.

Browser (P07 + prior): rail and headers identical to RadiAnt's text; close prior panel → click current Brain 2.00 →
Ctrl+click prior Brain 2.00 → 1×2, prior at 1/120, active; drag prior Topogram onto the left panel → left shows it
with the prior date; prior tooltip identical to RadiAnt; Manual 1 → 21 in both; Ctrl+click to 1×3 and 2×2 mixed;
Compare Off → only current panels, one rail block; Compare on → current | prior; MPR from the prior panel loads the
prior's study; DICOM tags show 20260611; export of a prior image DONE; ellipse on the prior saved to the prior study
(current untouched) and back after reload; paste current → prior saved to the prior; key image on the prior saved
to the prior and removed again; time-intensity lists prior and current; Shift+F4 then a prior series → 1×1 prior;
P04 (one study) → one block; Shift+F12 masks the rail name. Test measurements deleted afterwards.

## Card 6/7 (open parts) — Open multiple series (F4) and Split series (Ctrl+F5) (done, FR-VW-034, FR-VW-035), 2026-11-30

**Open multiple series** — RadiAnt 2026.1 on P04 (and P07 + prior), from Split screen ▾ (the F4 key sent through Wine
did not reach it; the menu entry did):
- Dialog "Open multiple series", line "Please select series for opening in multiple panels (hold CTRL key and click left
  mouse button to change selection)", columns Number · Time (series time) · Modality · Series description · Patient
  ("ANON P04"), rows in series order; with a prior open, the prior's rows first. Nothing selected at first.
- Click = one row, Ctrl+click toggles, Shift+click = range; double-click a row opens only that series (1×1).
- Find text: any column, any case ("ART" → Liver_Art ax + sag Radial; "11:21" → sag Radial + Vein).
- OK: panels in list order (Vein, NC, Art clicked → NC | Art | Vein), the last panel active; 3 → three side by side
  (not the card's 2 + 1), 4 → 2×2, 5 → 3 + 2, 6 → 3×2. A series already open keeps its image (Art stayed at 51).
  OK with nothing selected, Cancel and Esc change nothing.

**Split series** — RadiAnt 2026.1 on the synthetic study of capture 07g (builder rebuilt without numpy, same positions):
- TWO STACKS (from Im 1 and from Im 75) → 70/70 (img 70, z −172.5) | 50/50 (img 120, z −122.5).
- NORMAL | DWI (DWI active) → 2×2: NORMAL unchanged, b0 (img 20), b500 (img 40), b1000 (img 60), each 20/20, the
  last part (b1000) active. DWI (active) | NORMAL → b0 | NORMAL / b500 | b1000: part 1 replaces the active panel, the
  other parts go after the last panel.
- TWO ORIENT → axial 50/50 | coronal 1/30 (img 51, y −60). TWO PHASES → 60/60 | 40/40.
- NORMAL: the menu entry is enabled (2026.1) and Ctrl+F5 only jumps 1/60 → 60/60.
- Headers have no part suffix ("… - DWI LIKE"); with no acquisition/series time the header shows the study date/time.
- Rule for the image shown: each part opens at its image lowest along the slice normal (axial: lowest z; the coronal
  part rises in y, so its first image). Card text said Im 1 and "(part 1/2)"; RadiAnt does neither.

Telerad: F4 / Split screen ▾ → Open multiple series (same text, columns, selection, Find, OK/Cancel/Esc, list order,
last panel active, both studies when a prior is open). Telerad opens at most 6 panels: with more selected the dialog
says so and the first 6 open (RadiAnt: 7 → 3×3; needs card 7.1). Ctrl+F5 / Split screen ▾ → Split series
(`splitSeries.ts`: parts by orientation, then by repeat; `ViewportSlot.part`); a rail click puts the whole series back;
Ctrl+F5 on a part or a normal series only moves to the lowest image. Panel header: study date/time when the image has
no acquisition, content or series time (as RadiAnt).

Browser: P04 rows identical to RadiAnt (times to the second); Find, Ctrl/Shift selection, 3/4/5/6 layouts, last panel
active, double-click, Esc, empty OK; 8 selected → note + first 6; P07 + prior → 6 rows prior first, prior | current.
Split study uploaded to local Telerad: TWO STACKS 70/70 | 50/50 (img 70, img 120); NORMAL | DWI and DWI | NORMAL as
RadiAnt with b0/b500/b1000 burned labels; TWO ORIENT 50/50 | 1/30; TWO PHASES 60/60 | 40/40; NORMAL 1/60 → 60/60;
Ctrl+F5 on a part: no change; rail click on the b500 panel → 1/60 there only. Real keys in Chrome (Linux): Ctrl+F5
split the active panel and did not reload the page; F4 opened the dialog, Esc closed it.

## Card 6 (part) — In-panel reformat: Ctrl+Alt+1 Coronal, Ctrl+Alt+2 Sagittal, Ctrl+Alt+3 Axial (done, FR-VW-036), 2026-11-30

RadiAnt 2026.1 on P04 Liver_Delay (512 rows × 732 columns, 0.457 mm pixels, 239 slices):
- MPR button ▾: 3D MPR │ Coronal Ctrl+Alt+1 · Sagittal Ctrl+Alt+2 · ✓ Axial Ctrl+Alt+3 (tick = plane of the active panel).
- Ctrl+Alt+1: the active panel turns coronal in place ("Creating MPR series…" in the status bar), opens on 257/512
  (one slice per pixel row, slice floor(N/2)+1), S at the top, "T: 0.5mm", window unchanged; header unchanged.
- Ctrl+Alt+2: sagittal, 367/732 (one slice per column). Ctrl+Alt+3: back to the original images at image 1 (from
  61/239 → 1/239).
- Home on a reformatted panel goes to the first series (Topogram, normal images), like Home / End / ← / → on any
  panel; numbering runs the same way in RadiAnt and Telerad (lower Im toward the back: RadiAnt 160 kidney level,
  248 bowel and iliac wings; Telerad 160 spine and kidney, 252 bowel and hips — Telerad's 160 looked a few mm deeper,
  possibly RadiAnt not yet redrawn after fast wheel clicks; not confirmed).
- F2 does nothing on a reformatted panel (the MIP/MinIP/Avg + thickness part of the card is the 3D MPR window's,
  which Telerad already has). A Topogram (1 image) greys the MPR button (with cine and 3D).

Telerad: a reformatted panel is a Cornerstone volume view (`ReformatViewport`) sliced along the volume's own rows /
columns, so the tilted P04 gives 512 / 732 slices like RadiAnt (room axes gave 533 / 764). Opens on floor(N/2)+1;
overlay WL/WW (same conversion as the stack panels), "n / N", "T: 0.5mm", orientation letters measured on screen;
F12 hides them. Wheel down = next slice, Ctrl+wheel zooms; ↑ ↓ PageUp PageDown (10); ← → Home End change the series
and leave the reformat (as RadiAnt); mouse buttons follow
the shared RadiAnt bindings (Browse, Window, Pan, Zoom; Ctrl+left = window), with Browse/Window/Pan/Zoom buttons in
the toolbar. A rail click shows the clicked series' normal images. Split series is off on a reformatted panel.

Not on a reformatted panel yet (they stay on the original images): measurements (RadiAnt allows them, keeps none),
key images, export of the reformatted image, DICOM tags, sync and time-intensity. Telerad's stack panels show no
orientation letters (RadiAnt does) — a separate gap.
Reference lines from the MPR window (card 6.5) need the floating MPR window (card 6.1).

Browser (P04, Liver_Delay | Liver_Delay): Ctrl+Alt+1 on the right panel → 257/512, WL 90 / WW 190, T: 0.5mm, S I R L;
left panel unchanged; Ctrl+Alt+2 → 367/732, S I A P; Ctrl+Alt+3 → 1/239; MPR ▾ ticks Coronal; ↓ 258, PageDown 268;
Home → Topogram, ← → previous series, End → last series (normal images); wheel 257 → 260 → 258; Ctrl+wheel no scroll; middle drag WW 190 → 670; Browse drag down 257 → 297;
F12 hides the overlay; maximise / restore / close; rail click → normal images; Topogram → MPR button grey and
Ctrl+Alt+1 does nothing; two full cycles with no console error or WebGL warning.

## Card 6.1 (part 1) — Floating 3D MPR window (done, FR-VW-037), 2026-11-30

RadiAnt 2026.1 on P04 (main window 1850 × 1016 at 70,101):
- MPR button (or MPR ▾ → 3D MPR) opens a separate window "3D MPR - ANON P04 - 3/15/2026 11:18:32 AM - Liver_Delay 2.00
  Br40 S5 ax" (no age), 800 × 600 at 605,311 (centred over the main window); move, resize, minimise, maximise, close.
- Not modal: with the window open, a rail click changed the main panel (Liver_Vein); the window stayed.
- Every click opens a new window, also for the same series (3 windows: Delay, Vein, Vein). Esc does not close it.
- Inside (for part 2): sagittal top-left, axial bottom-left, coronal right half; squares sagittal blue, axial yellow,
  coronal pink; lines with round handles; "MPR" top-left, "WL: 90 WW: 190 [D]" bottom-left; double-click a pane →
  fills the window, again → back. Layout ▾: ✓ 2 Columns [2|1] · 2 Columns [1|2] · 3 Columns · 2 Rows [2|1] · 2 Rows
  [1|2] · 3 Rows │ Next layout F4 │ Maximize viewport Enter. Toolbar: reset, save ▾, print ▾ │ layout ▾, crosshair ▾
  │ 3D rotate, roll, browse, pan, zoom ▾, window ▾, thickness ▾ │ measurements ▾ │ settings … full screen. No 3D / MIP
  pane (3D VR is its own window, card 8.2).

Telerad (part 1): MPR no longer replaces the reading layout. It opens `MprWindow` over the page (800 × 600 centred,
each next one 24 px lower), RadiAnt title, drag / resize (edges, corner) / minimise (bar at the bottom) / maximise
(also double-click the title) / close; the window comes to the front when clicked; viewer keys stand down while it has
the focus. Every click opens a new window; at most 3 (each keeps its own volume in memory) — a fourth shows a message.
Inside is today's MPR view unchanged (axial | sagittal / coronal | MIP-VR, with the nine 3D presets) with Link views
moved into its toolbar; resizing keeps zoom, pan and slices. Part 2: RadiAnt's panes, colours, overlay, layouts and
toolbar; pop-out to a second browser window with the reference lines (card 6.5).

Browser (P04, Liver_Art | Liver_Delay): window 800 × 600 at 525,138 in a 1850 × 876 page, title as RadiAnt; panels
underneath unchanged (same slices, W/L, zoom); drag −200/−60, resize to 950 × 700, minimise → bar 260 × 32 at the
bottom, restore same place and size, maximise → 1850 × 876, restore; rail click with the window open → Liver_Vein in
the active panel; 2nd and 3rd windows (same series too), 4th → message; ↓ with the focus in the window does not move
the panels (control without window: 1 → 4); close all → panels unchanged; GAP2_5 series → slice interval warning,
then the window. Open/close on a normal series: no console errors.

Found (pre-existing, MprViewer unchanged): on the GAP2_5 test series (irregular gaps) Cornerstone cannot build the
volume geometry; the crosshairs throw on every camera change and the MIP pane stays empty. To fix with part 2.

## Card 6.1 (part 2a) — 3D MPR window panes: layouts, colours, overlay, F4 / Enter / double-click (done, FR-VW-038), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D MPR window):
- Default 2 Columns [2|1]: sagittal (top-left, active: white dot in its blue square), axial (bottom-left, yellow),
  coronal (right half, pink). Colours sampled: sagittal #33bbff, axial #ffe30d, coronal #ff3d89; the reference lines
  use the colour of the plane they show (sagittal pane: yellow axial line, pink coronal line).
- Each pane: "MPR" top-left, "WL: 90 WW: 190 [D]" bottom-left, orientation letters at the line ends.
- Clicking a pane moves the white dot there. Enter maximises the active pane, Enter again restores; double-click the same.
- F4 order: 2 Columns [2|1] → [1|2] (coronal | sagittal over axial) → 3 Columns (sagittal | coronal | axial) →
  2 Rows [2|1] (sagittal | coronal over a wide axial) → 2 Rows [1|2] (wide axial over sagittal | coronal) → 3 Rows
  (sagittal / coronal / axial) → back.
- Lines: hovering shows a dot at the crossing; dragging a line away from the centre rotates it (oblique) — crosshair
  tool behaviour, part 2b.

Telerad: the same default layout, the six layouts in Layout ▾ (+ Telerad "2 × 2 with 3D", the MIP / VR pane with the
nine 3D presets, built only while that layout shows), Next layout F4, Maximize viewport Enter, double-click; RadiAnt
colours on squares and crosshair lines, white dot on the active pane, "MPR" / "WL … [D]" / letters per pane.
Fix: the page re-rendered MprViewer with a new (equal) image list, which reloaded the volume under the open panes and
broke the crosshairs ("Cannot read properties of undefined (reading '0')", hundreds per second); it reloads only when
the series' images change. (It showed with the GAP2_5 series because closing its warning re-rendered the page.)

Browser (P04 Liver_Delay): default layout and overlay as RadiAnt (letters A P R L / S I A P / S I R L, WL 90/190 [D]);
click axial → dot moves; F4 through the six areas in RadiAnt order and back; Enter → axial alone, Enter → back;
double-click coronal → alone, again → back; menu as RadiAnt + "2 × 2 with 3D" (Telerad) → MIP 10 mm pane, VR → Angio,
9 presets; GAP2_5 → warning, close → window, no errors; no console errors in the whole run.
Part 2b: RadiAnt toolbar (reset, save, print, crosshair ▾, 3D rotate, roll, browse, pan, zoom, window, thickness
MPR/MIP/MinIP/Avg + F2, measurements, settings, full screen) and the line behaviour (drag rotates, centre moves).

## Card 6.1 (part 2b) — 3D MPR toolbar: reset, axes, browse / pan / zoom / window, thickness MPR·MIP·MinIP·Avg (done, FR-VW-039), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D MPR window):
- Toolbar and tooltips: Reset scene (Ctrl+R), Save ▾ (Save image Ctrl+E · Save all images Shift+E │ Copy to clipboard
  Ctrl+C · Copy all to clipboard Shift+C), Print ▾ (Print Ctrl+P · Print all Ctrl+Shift+P) │ Layout ▾, crosshair ▾ (Axes
  F3 · Auto centering ▸ · Center all Ctrl+F3 │ Synchronize with ▸) │ 3D rotate (R), Roll (T), Browse (B), Pan (M), Zoom (Z ▾
  Fill viewport Ctrl+0), Adjust window (W ▾ Default 0 · 1 · CT Abdomen 2 … Stroke 8 │ Negative F11 │ Custom window
  Ctrl+F11 │ Synchronize window settings), Thickness (H ▾ MPR · MIP · MinIP · Avg │ Next mode F2) │ Measurements and tools ▾
  (Length · Ellipse E · Rectangle U · Closed polygon G · Open polygon O · Angle A · Arrow Y) │ Settings (✓ CPU │
  Progressive rendering ▸) … Full screen mode. Mouse glyphs as the main toolbar.
- F2 on the active pane: MPR → MIP 10.0mm → MinIP 10.0mm → Avg 10.0mm → MPR; other panes keep "MPR"; the slab shows as
  dashed lines (in the plane's colour) in the other panes; window unchanged (MinIP stays 90 / 190 [D] — the card's
  "CT Lungs once" is not RadiAnt).
- Thickness (H) drag: +60 px 10.0 → 12.7 mm, −200 px → 3.6 mm (a tenth of the 0.457 mm pixel per screen pixel), down to
  nothing → "MPR", up 100 px from there → "MinIP 4.6mm" (the last projection).
- A window drag changes all three panes (WW 190 → 240 for 100 px). F3 hides / shows the lines. Ctrl+R → MPR, 90 / 190.

Telerad: the toolbar in RadiAnt's order with Reset scene, Layout ▾, Axes (F3; replaces "Link views"), Browse, Pan, Zoom
(▾ Fill viewport Ctrl+0), Adjust window (▾ Default 0, Full dynamic 1, the CT presets 2–8, Negative F11; the preset chips
are gone), Thickness (▾ + F2 + H drag, rules in mprThickness.ts) and Full screen mode; keys B M Z W H, 0–9, F11, F2, F3,
Ctrl+R (does not reload the browser), Ctrl+0 while the window has the focus. Left button = the chosen tool, middle =
window, right = zoom, Shift+left = pan, Ctrl+left = window; the crosshair lines stay grabbable with any tool; wheel down =
next slice, Ctrl+wheel zooms; window changes reach all three panes.

Browser (P04 Liver_Delay): F2 labels exactly RadiAnt's, other panes "MPR", window unchanged; dashed slab lines in the
axial and coronal panes; H drag MIP 10.0 → 12.7 → 3.6 → MPR → 4.6 as RadiAnt; middle drag → all three panes; 7 → CT
Lungs −400 / 1500 on all panes, 0 → 90 / 190 [D]; Window ▾ as RadiAnt (Default 0, Full dynamic 1, CT Abdomen 2 … Stroke
8, Negative F11); F3 off / on; Ctrl+R → all MPR, 90 / 190 [D]; real Ctrl+R in Chrome: no page reload, scene reset;
wheel down on axial moves the axial line down in the sagittal pane; no console errors.

Not yet (part 2c): 3D rotate / Roll / dragging a line rotates it (oblique), Save ▾, Print ▾, Measurements ▾, Settings,
Auto centering, Center all, Synchronize with, Custom window, Synchronize window settings. Telerad's window drag is faster
than RadiAnt's (Cornerstone's default sensitivity).

## Card 6.1 (part 2c) — Oblique MPR: line drag turns, 3D rotate (R), Roll (T) (done, FR-VW-040), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D MPR window, default layout, sagittal pane 400 × 282):
- Dragging the crossing (+50, +40 px) moves both lines: the coronal line backwards, the axial line down.
- Dragging the axial (yellow) line far from the centre (x 60) or near it (x 160) down by 52 px turns both lines round
  the centre (about 20° at 140 px from it, more when nearer); the axial and coronal panes become oblique cuts.
- 3D rotate (R): a drag of 80 px to the right in the sagittal pane turned the sagittal and coronal planes round the
  head–foot axis (the axial pane's sagittal line 90° → 77.3°; 160 px → 64.5°: one radian per 360 px); the axial image
  stayed upright. 80 px down: the coronal pane's axial line 0° → −12.7°.
- Roll (T): 80 px sideways at the top-left of the sagittal pane turned its view 45.5° (the angle swept round the pane
  centre); letters became AS / IA / SP; the other panes did not change.
- Ctrl+R resets everything.

Telerad: `RadiantCrosshairsTool` (a Cornerstone CrosshairsTool whose grab near one line turns instead of shifting,
and whose crossing — inside Cornerstone's gap — moves both lines); 3D rotate (R) turns the plane cameras round the
crosshair centre (`mprRotate.ts`, rate and signs measured on RadiAnt); Roll (T) is Cornerstone's PlanarRotateTool;
orientation letters combine axes with at least a quarter of the direction, largest first; 3D rotate and Roll buttons
between Axes and Browse, keys R and T.

Browser (P04 Liver_Delay): line drag at x 60 down 52 px → yellow line ≈ 20° rising to the right, pink tilted the same
way as RadiAnt; crossing drag → both lines moved (+50, +40); 3D rotate 80 px right → axial pane's sagittal line 77.3°
(RadiAnt 77.3°), 80 px down → coronal pane's axial line −12.7° (RadiAnt −12.7°); Roll 80 px → 41.5° (the angle swept
round Telerad's pane centre) with letters SA / IP / AI / PS; Ctrl+R → S I A P; no console errors.
Still not done (later): Save ▾, Print ▾, Measurements ▾, Settings, Auto centering, Center all, Synchronize with,
Custom window; reference lines in the main viewer and pop-out (card 6.5).

## Card 6.5 / Annotations — Cross reference lines (Ctrl+F12) in the main viewer (done, FR-VW-041), 2026-12-01

Card 6.5 asked for the 3D MPR window's planes as lines in the main viewer. RadiAnt 2026.1 does not draw them (P04
Liver_Delay in the main panel and in an open 3D MPR window, Cross reference lines on: no lines in the main panel),
so that part is skipped (RadiAnt over the card). Its windows are ordinary desktop windows, so "pop out" has no
RadiAnt counterpart either.

What RadiAnt does have, and Telerad lacked: Annotations ▾ ✓ Cross reference lines (Ctrl+F12), on by default.
RadiAnt 2026.1, P04:
- Liver_Delay | Topogram: with the axial active (121/239) a dark-yellow line (#ceb606) on the Topogram, slightly
  tilted, only as wide as the axial field of view; at 1/239 none (above the Topogram). With the Topogram active a line
  across the axial. Only the active panel's image is drawn.
- Ctrl+F12 hides / shows them.
- Liver_Delay | Liver_Delay reformatted coronal (Ctrl+Alt+1): coronal active → line across the axial; axial active →
  line on the coronal, as wide as the axial image.

Telerad: `crossRef.ts` (image rectangle × plane), `CrossRefLine` / `useCrossRef` in both panel kinds (stack and
in-panel reformat): each panel reports its current plane, the page hands the active panel's plane to the others,
which draw the segment (same frame of reference, else same study; parallel → none). Annotations ▾ gets ✓ Cross
reference lines Ctrl+F12 (kept per browser, on by default).

Browser (P04): Liver_Delay 2/239 → line above the Topogram (as RadiAnt at 1/239); 121/239 → line on the Topogram x 164
– 623 (axial width), slightly tilted; Topogram active → line across the axial; Ctrl+F12 off / on; axial | coronal
reformat both ways, the coronal's line as wide as the axial image; menu ✓ Cross reference lines Ctrl+F12; no console
errors. (RadiAnt's Annotations ▾ also has Hide DICOM overlay Ctrl+Shift+F12 — not in Telerad yet.)

## Card 8.2 — 3D VR window (F3): title, toolbar, overlay, orientation cube (done, FR-VW-042), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay:
- F3 → window "3D VR - ANON P04 - 3/15/2026 11:18:31 AM - Liver_Delay 2.00 Br40 S5 ax" (no age), 640 × 480, centred;
  front view, Angio preset; overlay "VR" top-left, "WL: 287 WW: 332" bottom-left, "L-R: 0.0° S-I: 0.0° Roll: 0.0°"
  bottom-right, letters, and an orientation cube top-right (A/P #822a2a, R/L #2a2a82, S/I #2a822a, white letters).
- Toolbar and tooltips: Reset scene (Ctrl+R) │ Save image (Ctrl+E) ▾ (Save image, Export movie ▸ │ Copy to
  clipboard Ctrl+C │ Save 3D model as STL), Print (Ctrl+P) │ 3D snapshots (F3) ▾ (Take snapshot K, Next ], Previous [ │
  Load Ctrl+F3, Save Shift+F3), Toggle annotations (F12) │ 3D rotate (R) ▾ (Anterior 1 … Inferior 6), Roll (T), Pan (M),
  Zoom (Z) ▾ (Fit volume Ctrl+0), Adjust window (W) ▾ (Default window 0 │ Custom window Ctrl+F11 │ ✓ Shading
  Ctrl+S), Scalpel (S) ▾ (Restore volume Ctrl+Alt+0 │ Undo, Redo, Clear history) │ Measurements and tools ▾ (Length L,
  Arrow Y) │ 3D presets (the nine) │ Settings (✓ CPU │ Progressive rendering ▸) … Full screen.
- Views: Left (3) → L-R 90.0° (cube L), Superior (5) → S-I 90.0° (cube S). 3D rotate 200 px right → L-R −31.8°, then
  200 px down → S-I 31.8° (cube shows R, A, then S). Roll 80 px at the top → Roll −29.9°. Adjust window: 100 px right →
  WW 332 → 382, 100 px down → WL 287 → 237.

Telerad: `VrViewer` in the floating window (640 × 480, title "3D VR - …"), opened by F3 or the 3D button next to MPR
(grey for a Topogram, as RadiAnt). 3D view with the RadiAnt presets (window drag moves the colour / opacity curve);
3D rotate at one radian per 360 px; Roll (PlanarRotateTool), Pan, Zoom; views 1–6; Reset Ctrl+R; Fit volume Ctrl+0;
Default window 0; F12; full screen. Angles from the camera (`vrView.ts`); the orientation cube is built with vtk.js
(Cornerstone's OrientationMarkerTool only looks at the page's first rendering engine). MIP presets: Cornerstone's
3D view does not draw MIP, so they switch to an orthographic view with maximum-intensity blending through the whole
volume — still rotatable; switching keeps the view direction. Save, Print, 3D snapshots, Scalpel, Measurements and
Settings are shown greyed (cards 8.5, 8.6, 3D measurements, 3D settings).

Browser (P04 Liver_Delay): title, size, overlay and letters as RadiAnt; red A cube; rotate 200 px right → L-R −31.8°,
down → S-I 31.8° (as RadiAnt); views 1–6 (Left 90°, Right −90°, Superior 90°, Inferior −90°); Roll → −30.1° (RadiAnt
−29.9°, the angle swept round the view centre); window → WW 382 / WL 237 (as RadiAnt); cube turns with the view (R and
A faces); F12, Ctrl+R; MIP B/W bright bone projection, rotatable, −19.1° for 120 px as in VR; MIP B/W Inverse dark on
white; back to Angio keeps the view; Topogram → 3D button grey, F3 nothing; no console errors.

### Card 8.4 — 3D mouse tools: wheel zoom and real Ctrl+R (2026-12-01)

Card 8.4's items are covered by the 3D VR window (card 8.2): 3D rotate (200 px → L-R −31.8°; down → S-I **+31.8°** in
RadiAnt, the card's −31.8° is not RadiAnt), Roll, Pan, Zoom, Adjust window (RadiAnt **+50** WW per 100 px, not the
card's +100), angles with one decimal, cube faces, Ctrl+R. Added: the mouse wheel zooms the 3D view (up = closer, 1.25
per step, as Ctrl+wheel in the panels). In RadiAnt 2026.1 under Wine the wheel changed nothing in the VR window (also
with Ctrl; the same wheel events scrolled the main window 1 → 6), possibly because Wine does not pass wheel events to
its OpenGL view — so the wheel follows the card. Browser: two steps up zoom in, two down back; a real Ctrl+R in
Chrome resets the 3D view (−19.1° → 0.0°) without reloading the page. "Removes cuts" comes with card 8.5.

## Card 8.5 — 3D VR Scalpel (done, FR-VW-042), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D VR window):
- S, then a drag draws a closed area: green, translucent, bright green edge. A bar at the bottom centre: Cut inside
  (Del) · Cut outside (Enter) · Clear area (Esc).
- Del → a hole exactly the area; from the side (3) a tunnel through the whole depth. Enter → only the part inside the
  area remains. Esc → the area goes, nothing cut.
- Scalpel ▾: Restore volume Ctrl+Alt+0 (grey without cuts) │ Undo Ctrl+Z · Redo Ctrl+Y · Clear history Ctrl+Shift+Alt+Z.
- Ctrl+R shows the whole volume; it is a step of the history: Ctrl+Z after it brings the cut back, Ctrl+Y restores again.

Telerad (`vrScalpel.ts`, `VrViewer`): same drawing, bar, keys and menu. The first cut makes this window's own copy of
the volume (the main viewer and MPR windows stay whole); a cut sets the voxels whose view position falls inside /
outside the area to the volume's lowest value, through the whole depth (parallel projection). New cuts are applied on
top; Undo rebuilds from the original; with no cuts left the original is shown again and the copy dropped. Reset
scene and Restore volume are history steps, as RadiAnt.

Browser (P04 Liver_Delay): area and bar as RadiAnt; Del → hole matching the drawn outline, side view → tunnel
through the whole depth; Ctrl+Z → whole; Enter → only the area's part (as RadiAnt); Ctrl+R → whole at 0.0°; Ctrl+Z →
the cut back, Ctrl+Y; cut shown with MIP B/W too; Esc clears the area; no console errors. Found and fixed: dropping
the copy left its slice images cached ("imageId already in cache" on the next cut).

## Card 8.6 — 3D VR window: Save ▾, Print, 3D snapshots (done, FR-VW-042), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D VR window):
- Save ▾ (the icon itself = Save image): Save image Ctrl+E · Export movie ▸ │ Copy to clipboard Ctrl+C │ Save 3D model
  as STL. Ctrl+E asks for a folder, then writes "3D_VR_-_ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax_0000.jpg"
  — the window title with spaces, slashes and colons as "_", and a counter — 640 × 442 (the 3D view as on screen,
  overlay text and cube included). The card's "3D-CT HEAD-20261128-143005.jpg" is not RadiAnt's name.
- 3D snapshots ▾: 3D snapshots F3 │ Take snapshot K · Next ] · Previous [ (grey without snapshots) │ Load Ctrl+F3 ·
  Save Shift+F3 (grey without snapshots). F3 opens a small "3D snapshots" window: list 1, 2, … (current highlighted;
  click = go there), Movie settings, Add, Delete, Load, Save.
- A snapshot brings back the view (angles, zoom), the preset and window, and the cuts. After taking 1 (left) and 2
  (front): [ → 1, [ → 2; after 3, ] → 1.
- Save suggests "ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax-3D-snapshot", type "3D snapshots"
  (.rdv3d, RadiAnt's own binary format with the study / series UIDs).

Telerad (`vrSnapshots.ts`, `VrViewer`): the same menus, keys and list window. Save image downloads the JPEG with
RadiAnt's name (the browser asks for no folder); Copy to clipboard puts a PNG on the clipboard; Print opens Telerad's
print preview with the 3D image (Ctrl+P does not open the browser's print dialog). Snapshots keep the camera, preset,
window and cuts (a snapshot's cuts come back as one undoable step); the snapshot file is Telerad's own JSON
("…-3D-snapshot.json", masks as run lengths), refused for another series. Export movie (card 8.8) and Save 3D model
as STL (card 8.11) are greyed. Not built: "Add to report as key image" from the card — not in RadiAnt's menu.

Browser (P04 Liver_Delay): Ctrl+E → the RadiAnt file name, JPEG 638 × 411 = the view, with overlay and cube; a real
Ctrl+C → PNG written to the clipboard; Ctrl+P → print preview with the 3D image; Right view + Bones B/W + K, then front
+ Angio, [ → L-R −90.0°, WL 800 WW 1200; three snapshots, ] 1 → 2 → 3 → 1; snapshot 2 comes back zoomed with its cut;
Shift+F3 → "ANON_…-3D-snapshot.json" (3 KB); window closed and reopened, Load → 1, 2, 3, ] → L-R −90.0° Bones B/W;
no console errors.

## Card "3D measurements: length (drag) and arrow" (done, FR-VW-042), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D VR window):
- Measurements and tools ▾: Length L · Arrow Y. Press – drag – release draws; two single clicks draw nothing.
- Length: green line, red + at the start, yellow + at the end, the value in yellow on a dark-red box at the end
  ("17.47 cm" across the iliac crests). Arrow: green line, small head at the release point; selected: yellow dots at
  both ends.
- Zoom (Z) and Adjust window keep the measurements (the line zooms with the view, the value stays 17.47 cm).
- **Turning the view removes them all**: after a 3D rotate of 9.5°, and after the views 1 / 3, nothing was left. The
  card's "Rotating 30° keeps the line on the bone" is not RadiAnt.

Telerad (`vrMeasure.ts`, `VrViewer`): the same tools, keys, look and behaviour. The ends are 3D points on the visible
surface under the mouse — the first point along the viewing ray where the preset's opacity curve (at the current
window) reaches 0.15, in the cut volume when there are cuts; MIP: the brightest point on the ray — so the value is
the 3D distance. Zoom / pan / window keep the measurements; 3D rotate, Roll, the views, Reset remove them. A click on a
measurement selects it; Delete removes it. Measurements are drawn into Save image / Copy / Print.

Browser (P04 Liver_Delay): two clicks → nothing; the ends sit on the visible edge (voxels 2 mm in front 80 / −3 HU,
at the end 202 / 179, 2 mm behind 463 / 431); the 3D length is longer than the flat on-screen distance where the ends
are at different depths (6.06 vs 4.51 cm, depth difference 4.1 cm); wheel zoom → line 191 → 239 px, value kept; window
→ kept; 3D rotate, view 3, Roll −29° → removed; Delete → removed; MIP B/W → the end on the brightest voxel of the ray
(858 = the ray maximum); Save image shows the line and value.

## Card "3D settings: rendering device and progressive rendering" (done, FR-VW-042), 2026-12-01

RadiAnt 2026.1 (3D VR window widened to 900 px — at 640 px its gear is cut off the toolbar): Settings ▾ (gear) =
✓ CPU │ Progressive rendering ▸ ✓ Favor performance · Balanced · Favor resolution. Favor performance was ticked here
(the card says Favor resolution in its test and Balanced as expected default; RadiAnt keeps the choice in its own
settings, so an earlier test may have changed it).

Telerad (`vrSettings.ts`, `VrViewer`): Settings ▾ = ✓ GPU (WebGL) (Telerad has no CPU renderer) │ Progressive rendering
▸ the same three, Favor performance by default, kept in this browser. vtk.js's own low-resolution mode only runs with
an animating interactor, which Cornerstone's offscreen rendering does not use, so Telerad coarsens the ray step while
the mouse drags or wheels (Favor performance ×2.5, Balanced ×1.6, Favor resolution ×1) and draws the full image
0.3 s after it stops. ×4 was tried and dropped: grainy, the liver turned see-through. The VR toolbar buttons are a
little narrower so the row (now with the gear) still fits 640 px.

Browser (P04 Liver_Delay): menu as above; drag → step 0.486 → 1.214 mm (×2.5), back to 0.486 0.3 s after release;
Balanced ×1.6, Favor resolution unchanged; wheel the same; continuous rotation ≈ 15–19 frames/s full, ≈ 20 at ×2, ≈ 26 at
×4; the choice is ticked again after reloading the page; the toolbar fits 640 px with Full screen visible; no console
errors.

## Card 7.1 (step 1 of 3) — One rendering engine for the reading layout, 2026-12-01

Architecture card (allowed 2026-12-01). Before: every panel (`DicomViewport`) and every in-panel reformat
(`ReformatViewport`) built its own Cornerstone RenderingEngine, i.e. its own WebGL context; browsers keep ≈ 16 per page
and kill the oldest (black / frozen panel), so Telerad stopped at 6 panels and a 5 × 5 layout was impossible.

Decision: one shared engine for the reading layout (`cornerstone/sharedEngine.ts`, Cornerstone's default context-pool
engine with `webGlContextCount: 1`). Each panel only enables / disables its own viewport and keeps its own tool group;
empty panels add nothing; resizes of all panels are combined into one per frame (cameras kept) and each panel then
refreshes its Zoom %; the engine is released 1 s after the last panel leaves (a layout change keeps it). 3D MPR / VR
windows keep their own engines (≤ 3). Rejected: Cornerstone's tiled engine (one huge hidden canvas: heavy on the GPU
at 25 panels) and CPU rendering for small panels (slow on CT, no reformat).

Browser (P04, same steps before → after):
| | before | after |
|---|---|---|
| 2 × 2 (F4, 4 series) to all four images | 265–315 ms | 186–211 ms |
| 6 panels (F4, 8 series) | 552 ms | 198 ms |
| new WebGL contexts for 6 panels | 9 | 0 |
| contexts killed by the browser (6 panels + MPR opened / closed twice) | 0 | 0 |

Unchanged (checked): Zoom % after 1×2 → 2×2 (135 / 130 → 66 / 63 %, as before — found and fixed on the way: the label
stayed stale after the combined resize); maximise / restore keeps zoom (113 % → 113 %); wheel scrolls only its panel;
F5 sync scrolls all; in-panel coronal reformat (now in the same engine); cross reference lines (same panels as before —
none on a panel whose slice the reformatted series does not reach); 3D MPR opened / closed twice; worklist and back
(engine released, rebuilt). Next: step 2 — 5 × 5 grid picker and layouts up to 25 panels; step 3 — F4 / Split series
above 6 panels.

## Card 7.1 (step 2 of 3) — Split screen picker up to 5 × 5, 2026-12-01

RadiAnt 2026.1 (P04):
- The Split screen icon opens a 5 × 5 grid of grey squares under it; the squares from the top-left to the pointer light
  up (3rd column, 2nd row → 6); a click gives that many columns × rows. **No caption** (the card's "3 × 2" caption is
  not RadiAnt). Esc closes it with no change. ▾ opens the menu, which has **no layout entries**.
- 1 × 1 with Liver_Delay at Im 39 → 3 × 2: Delay stays top-left at Im 39; the other five are black and empty (header
  with ☐ / × only, no hint text).
- Series keep their **reading order**, not their grid place: 3 × 1 NC, Art, Delay → 2 × 3 gives NC, Art / Delay, empty
  / empty, empty. Fewer panels drop the last ones: 2 × 2 NC, Art, Vein, Topogram → 2 × 1 keeps NC, Art.
- After a pick the **last panel is active**: with the left panel active, 3 × 1 → a rail click fills the 3rd panel.
- With the empty panel active the image tools on the toolbar are greyed.

Telerad (`viewportLayout.ts` `pickGrid` / `gridLayout`, `GridPicker`): the same picker (also arrow keys + Enter),
any grid up to 5 × 5 (`g<cols>x<rows>`; the named layouts keep their names), empty panels (black, ☐ / ×, filled by a
rail click or drop), reading order kept, last panel active, the menu without the 1×1 / 1×2 / 2×2 entries, the Split
screen icon always the 2 × 2 icon (as RadiAnt). While the active panel is empty (also after Close all panels) the image
tools stay on the toolbar greyed (an inert copy of the last ones shown). Not built: the card's hint "Click a series on
the left" (not RadiAnt). Ctrl+click, F4 and Ctrl+F5 still stop at 6 panels (step 3).

Browser (P04): picker 25 squares, 3 × 2 hover → 6 lit; 1 × 1 Delay Im 39 → 3 × 2: Delay top-left at 39 / 239, five
empty black panels, last active, rail NC → last panel; **5 × 5 with all 25 panels filled** (8 series repeated): all 25
drawn, every multi-image panel scrolls with the wheel (21; 4 are the one-image Topogram), 3D MPR opened / closed twice
→ all 25 still drawn, **0 WebGL contexts killed** (no new contexts at all); Esc → no change; 5 × 5 → 2 × 1 keeps the
first two; → 2 × 2 adds two empty, last active; Shift+F4 then picker 2 × 2 → four empty panels; greyed tools while
the active panel is empty, live again after a rail click.

## Card 7.1 (step 3 of 3) — More than 6 panels from F4, Split series and Ctrl+click, 2026-12-01

RadiAnt 2026.1, on two synthetic CT studies made for this (scratchpad `make_many.py`: 12 plain series + "8 PHASES" +
"12 PHASES"; `make_25.py`: 25 plain series of 3 images; both uploaded to the local Telerad):
- Open multiple series (F4) with the first n series (n = 7–17, 20, 21, 25), Split series and Ctrl+click all use one
  rule: **1 row up to 3 panels, 2 rows up to 9, 3 rows up to 20, 4 rows above; ⌈n / rows⌉ panels per row and the rest
  in the last row, whose panels are wider.** 7 → 4 + 3, 8 → 4 + 4, 9 → 5 + 4, 10 → 4 + 4 + 2, 11 → 4 + 4 + 3,
  12 → 4 + 4 + 4, 13 → 5 + 5 + 3, 14 → 5 + 5 + 4, 15 → 5 + 5 + 5, 16 → 6 + 6 + 4, 17 → 6 + 6 + 5, 20 → 7 + 7 + 6,
  21 → 6 + 6 + 6 + 3, 25 → 7 + 7 + 7 + 4 (up to 7 per row — wider than the 5 × 5 picker). No six-panel limit.
  (Not seen, inferred from the rule: 18, 19, 22–24.) My earlier guess "7 → 3 × 3" was wrong.
- Split series on 12 PHASES (1 × 1) → 12 panels 4 + 4 + 4, each at Im 10/10. Ctrl+click from those 12 → 13 =
  5 + 5 + 3, 14 = 5 + 5 + 4.

Telerad (`viewportLayout.ts` `rowCountsFor`, `layoutForCount`, row layouts `r<per row>-…` with wider panels in a
shorter row via grid spans): F4, Split series and Ctrl+click use the rule above, up to 25 panels (no six-panel cap; the F4
dialog's "Telerad opens up to …" note now only shows above 25).

Browser (synthetic studies): F4 7 → 4 + 3, 10 → 4 + 4 + 2, 16 → 6 + 6 + 4, 25 → 7 + 7 + 7 + 4, all panels drawn;
Split series 12 PHASES → 4 + 4 + 4, parts at 10 / 10, last active; Ctrl+click → 5 + 5 + 3, 5 + 5 + 4; no console errors.

## Card "3D MPR window: Save, Print, Measurements, Settings" (done, FR-VW-044), 2026-12-01

RadiAnt 2026.1 on P04 Liver_Delay (3D MPR window):
- Save ▾: Save image Ctrl+E = the **active pane** as a JPEG at its size (400 × 281), overlay, lines and colour square
  included, named `3D_MPR_-_<window title>_0000.jpg`; Save all images Shift+E = **all panes in one JPEG** (800 × 562,
  the whole pane area); Copy to clipboard Ctrl+C / Copy all to clipboard Shift+C. Print ▾: Print Ctrl+P · Print all
  Ctrl+Shift+P (system dialog). (Two test JPEGs landed on the Desktop — the folder dialog ignored a typed path — and
  were moved to the scratchpad.)
- Measurements and tools ▾: Length L · Ellipse E · Rectangle U · Closed polygon G · Open polygon O · Angle A · Arrow Y.
  The look is the main viewer's ("8.82 cm"; ellipse "Mean=-112.82 SD=396.37 / Max=140 Min=-1062 / Area=20.58 cm²",
  **no pixel count**).
- A measurement belongs to its pane's slice: scrolling that pane removes it and scrolling back does not bring it back.
  Scrolling another pane, a window change, a zoom drag and F2 (MIP 10 mm) keep it — with MIP the values are
  recomputed on the MIP (Max 140 → 164). Reset scene (Ctrl+R) removes all. (A 3D-rotate drag in the axial pane did not
  turn it in this test, so "turning removes" is taken from the scroll rule.)
- Settings: ✓ CPU │ Progressive rendering ▸ (as the 3D VR window).

Telerad (`cornerstone/mprMeasureTools.ts`, `domCapture.ts`, `MprViewer`): the same Save ▾ / Print ▾ (print preview),
Measurements ▾ (Length, Ellipse, Rectangle, Angle, Arrow without text and with the head at the release point; Closed /
Open polygon greyed — Telerad has no polygon tool yet, also not in the main viewer), keys L E U A Y, Delete removes the
selected one, removal when the pane's slice or plane changes, Ctrl+R removes all, closing the window removes them.
Each MPR window has its own copies of the tools (own tool names), so its measurements are never drawn in the main
viewer or another MPR window and never saved with the study. Settings ▾ as the 3D VR window (one stored choice;
progressive rendering on the 3D pane). The toolbar stays one row (slice-count text removed, buttons a little narrower).
Remaining difference: with a MIP / MinIP / Avg slab Cornerstone keeps measuring the voxels of the slice itself, while
RadiAnt recomputes on the projection.

Browser (P04): toolbar one row with Save, Print, Measurements, Settings; Length "10.68 cm" / "9.64 cm"; kept when the
sagittal pane scrolls, removed when the axial pane scrolls, not back after scrolling back; Ellipse / Rectangle labels
without "(… px)"; Angle "67.8 °"; Arrow without text box; F2 → MIP 10.0mm keeps the ellipse; Delete removes the
selected rectangle; Ctrl+E → `3D_MPR_-_…_0000.jpg` 398 × 265 (= the pane), Shift+E → `…_0001.jpg` 798 × 531 (= all
panes, lines, measurements, squares, text); Ctrl+Shift+P → print preview with the 798-wide image; Ctrl+R and closing the
window leave no measurements; nothing shown in the main viewer; no console errors. Found and fixed on the way: Save all
first painted the panes' dark backgrounds over their images; an ellipse drawn partly outside the image gets no values
(Cornerstone, as in the main viewer before its fix).

## Card 5.5 — Server-side window presets, per user and hospital-wide (done, FR-VW-046), 2026-12-01

Skipped on 2026-11-27 (open question: whose hospital, for radiologists who belong to none). Decided 2026-12-01:
"hospital-wide" = the hospital of the study that is open; a Telerad admin edits them; on the same key the user's own
wins, then the hospital's, then RadiAnt's; no "all hospitals" presets for now; starter presets (Stroke, Subdural, Liver)
are entered by the admin once the radiologists agree on the values (not seeded).

Telerad: table `wl_presets` (USER / HOSPITAL) + `wl_presets_saved` (V19); `GET/PUT /api/wl-presets/mine`,
`GET /api/studies/{id}/wl-presets` (the study's hospital, normal study access), `GET/PUT
/api/admin/hospitals/{id}/wl-presets` (admin); audit `WL_PRESETS_SAVE` / `WL_PRESETS_HOSPITAL_SAVE`; the dialog's
rules on the server (key 2–9 once and a name once per modality). Viewer (`wlPresetStore.ts`): starts from the browser
copy, then the server; the first time a user has nothing on the server this browser's presets are sent up; offline the
browser copy is used. W/L ▾ menu, keys 2–9 and the MPR window merge the three; Custom window → Presets lists the
hospital's read-only ("<hospital> presets (read-only; your own preset on the same key wins)"); admin page → Window
presets (pick a hospital, add / change / remove, Save).

Browser: rad's browser preset "Stroke 35/40 key 8" imported on opening P04 (server: saved). Admin → Demo General
Hospital: Stroke 8, Liver 9, CT Lungs wide 7, Subdural (no key) → on P04 the menu shows CT Lungs wide on 7 (hospital
over RadiAnt), Liver 9, Subdural, and each applies with its label ("WL: -600 WW: 1600 [CT Lungs wide]"); the dialog
lists the four read-only; adding the radiologist's own "My stroke" 40/80 on 8 → key 8 = My stroke (own over hospital),
saved on the server. City Medical Center study: RadiAnt's CT Lungs on 7, the radiologist's own presets, none of Demo
General Hospital's. Test presets removed afterwards (hospital list empty, rad's own back to Stroke 35/40 key 8).
Found on the way: Hibernate schema check (SMALLINT key column) — fixed in the entity.

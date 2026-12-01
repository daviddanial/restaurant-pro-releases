/**
 * Single source of truth for the image viewer's keyboard shortcuts.
 *
 * The keyboard handler (DicomViewport) and the menus (Measurements ▾, Edit measurements ›,
 * right-click on a measurement) both read this table, so the key shown in a menu and the key
 * that actually works can never differ. Labels and key text follow RadiAnt DICOM Viewer 2026.1
 * (checked side by side on 2026-11-27).
 *
 * Matching uses `KeyboardEvent.code` (physical key), so Shift and keyboard layouts do not change
 * which shortcut fires, and a modifier must match exactly: plain `C` selects Cobb angle, `Ctrl+C`
 * copies, `Ctrl+Shift+C` copies all. On macOS ⌘ counts as Ctrl.
 */

export type KeyCombo = {
  /** KeyboardEvent.code, e.g. 'KeyC', 'Delete', 'Minus', 'Equal', 'NumpadAdd'. */
  code: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
}

export type ShortcutId =
  // tools (left mouse button)
  | 'tool.browse'
  | 'tool.wwwc'
  | 'tool.pan'
  | 'tool.zoom'
  | 'tool.length'
  | 'tool.ellipse'
  | 'tool.angle'
  | 'tool.cobb'
  | 'tool.probe'
  // Measurements and tools ▾ → Edit measurements ›
  | 'measure.copySelected'
  | 'measure.copyAll'
  | 'measure.paste'
  | 'measure.duplicatePanels'
  | 'measure.duplicateSeries'
  | 'measure.deleteSelected'
  | 'measure.deleteImage'
  | 'measure.deleteSeries'
  | 'measure.deleteVisible'
  | 'measure.fontSmaller'
  | 'measure.fontLarger'
  | 'measure.timeIntensity'
  // Split screen ▾ (panels)
  | 'panel.openMultiple'
  | 'mpr.coronal'
  | 'view.vr3d'
  | 'mpr.sagittal'
  | 'mpr.axial'
  | 'panel.splitSeries'
  | 'panel.close'
  | 'panel.closeAll'
  | 'view.seriesBar'
  | 'view.toolbar'
  | 'view.distractionFree'
  // images and series
  | 'nav.prevImage'
  | 'nav.nextImage'
  | 'nav.skipBack'
  | 'nav.skipForward'
  | 'nav.prevSeries'
  | 'nav.nextSeries'
  | 'nav.firstSeries'
  | 'nav.lastSeries'
  | 'nav.cine'
  | 'sync.toggle'
  // Transformations ▾
  | 'transform.rotateCcw'
  | 'transform.rotateCw'
  | 'transform.rotate180'
  | 'transform.flipH'
  | 'transform.flipV'
  | 'transform.clear'
  // Zoom ▾
  | 'zoom.fill'
  | 'zoom.100'
  | 'zoom.200'
  | 'zoom.400'
  | 'zoom.800'
  | 'zoom.in'
  | 'zoom.out'
  // Adjust image window ▾
  | 'wl.default'
  | 'wl.full'
  | 'wl.preset'
  | 'wl.custom'
  // image, file, help
  | 'view.invert'
  | 'view.reset'
  | 'view.keyImage'
  | 'file.print'
  | 'file.worklist'
  | 'file.export'
  | 'view.fullscreen'
  | 'help.online'
  | 'help.shortcuts'
  // Annotations ▾
  | 'annot.toggle'
  | 'annot.crossRef'
  | 'annot.hidePatient'
  | 'annot.hideMeasurements'
  | 'annot.dicomTags'

export type ShortcutGroup = 'Tools' | 'Edit measurements' | 'Images and series' | 'Transformations' | 'Zoom' | 'Image window' | 'Image' | 'Annotations' | 'Print and help'

export type Shortcut = {
  id: ShortcutId
  /** Menu / tooltip text (RadiAnt wording where RadiAnt has the command). */
  label: string
  /** Any of these combinations triggers the command. The first one is shown in menus; [] = menu only. */
  combos: KeyCombo[]
  group: ShortcutGroup
  /** Telerad addition with no RadiAnt equivalent (marked in menus). */
  telerad?: boolean
  /** RadiAnt command whose feature is not built yet: listed (greyed) but the key does nothing. */
  pending?: boolean
}

const k = (code: string, mods: Omit<KeyCombo, 'code'> = {}): KeyCombo => ({ code, ...mods })
const ctrl = { ctrl: true }
const ctrlShift = { ctrl: true, shift: true }

/**
 * Keys and wording checked side by side in RadiAnt 2026.1 (2026-11-27): Transformations ▾, Zoom ▾,
 * Print ▾, Online help ▾ menus; ←/→ = series, PageUp/PageDown = 10 images (wrapping), Home/End =
 * first/last series, M = Pan image, B = Browse series.
 */
export const VIEWER_SHORTCUTS: readonly Shortcut[] = [
  { id: 'tool.browse', label: 'Browse series', combos: [k('KeyB')], group: 'Tools' },
  { id: 'tool.wwwc', label: 'Adjust image window', combos: [k('KeyW')], group: 'Tools' },
  { id: 'tool.pan', label: 'Pan image', combos: [k('KeyM')], group: 'Tools' },
  { id: 'tool.zoom', label: 'Zoom image', combos: [k('KeyZ')], group: 'Tools' },
  { id: 'tool.length', label: 'Length', combos: [k('KeyL')], group: 'Tools' },
  { id: 'tool.ellipse', label: 'Ellipse', combos: [k('KeyE')], group: 'Tools' },
  { id: 'tool.angle', label: 'Angle', combos: [k('KeyA')], group: 'Tools' },
  { id: 'tool.cobb', label: 'Cobb angle', combos: [k('KeyC')], group: 'Tools' },
  { id: 'tool.probe', label: 'HU probe', combos: [k('KeyH')], group: 'Tools', telerad: true },

  { id: 'measure.copySelected', label: 'Copy selected', combos: [k('KeyC', ctrl)], group: 'Edit measurements' },
  { id: 'measure.copyAll', label: 'Copy all', combos: [k('KeyC', ctrlShift)], group: 'Edit measurements' },
  { id: 'measure.paste', label: 'Paste', combos: [k('KeyV', ctrl)], group: 'Edit measurements' },
  { id: 'measure.duplicatePanels', label: 'Duplicate in other panels', combos: [k('KeyD', ctrlShift)], group: 'Edit measurements' },
  { id: 'measure.duplicateSeries', label: 'Duplicate in all images of the series', combos: [k('KeyD', { shift: true, alt: true })], group: 'Edit measurements' },
  { id: 'measure.deleteSelected', label: 'Delete selected', combos: [k('Delete'), k('Backspace')], group: 'Edit measurements' },
  { id: 'measure.deleteImage', label: 'Delete all in current image', combos: [k('Delete', ctrl)], group: 'Edit measurements' },
  { id: 'measure.deleteSeries', label: 'Delete all in current series', combos: [k('Delete', ctrlShift)], group: 'Edit measurements' },
  { id: 'measure.deleteVisible', label: 'Delete in all visible panels', combos: [k('Delete', { shift: true })], group: 'Edit measurements' },
  {
    id: 'measure.fontSmaller',
    label: 'Decrease font size',
    combos: [k('Minus', ctrlShift), k('NumpadSubtract', ctrlShift)],
    group: 'Edit measurements',
  },
  {
    id: 'measure.fontLarger',
    label: 'Increase font size',
    combos: [k('Equal', ctrlShift), k('NumpadAdd', ctrlShift)],
    group: 'Edit measurements',
  },

  { id: 'nav.prevImage', label: 'Previous image', combos: [k('ArrowUp')], group: 'Images and series' },
  { id: 'nav.nextImage', label: 'Next image', combos: [k('ArrowDown')], group: 'Images and series' },
  { id: 'nav.skipBack', label: 'Skip images back', combos: [k('PageUp')], group: 'Images and series' },
  { id: 'nav.skipForward', label: 'Skip images forward', combos: [k('PageDown')], group: 'Images and series' },
  { id: 'nav.prevSeries', label: 'Previous series', combos: [k('ArrowLeft')], group: 'Images and series' },
  { id: 'nav.nextSeries', label: 'Next series', combos: [k('ArrowRight')], group: 'Images and series' },
  { id: 'nav.firstSeries', label: 'First series', combos: [k('Home')], group: 'Images and series' },
  { id: 'nav.lastSeries', label: 'Last series', combos: [k('End')], group: 'Images and series' },
  { id: 'nav.cine', label: 'Cine (play / pause)', combos: [k('Space')], group: 'Images and series' },
  { id: 'sync.toggle', label: 'Toggle series synchronization', combos: [k('F5')], group: 'Images and series' },

  { id: 'transform.rotateCcw', label: 'Rotate 90° CCW', combos: [k('BracketLeft', ctrl), k('BracketLeft')], group: 'Transformations' },
  { id: 'transform.rotateCw', label: 'Rotate 90° CW', combos: [k('BracketRight', ctrl), k('BracketRight')], group: 'Transformations' },
  { id: 'transform.rotate180', label: 'Rotate 180°', combos: [], group: 'Transformations' },
  { id: 'transform.flipH', label: 'Flip horizontal', combos: [k('BracketLeft', ctrlShift)], group: 'Transformations' },
  { id: 'transform.flipV', label: 'Flip vertical', combos: [k('BracketRight', ctrlShift)], group: 'Transformations' },
  { id: 'transform.clear', label: 'Clear transformations', combos: [k('Backslash', ctrlShift)], group: 'Transformations' },

  { id: 'zoom.fill', label: 'Fill viewport', combos: [k('Digit0', ctrl), k('Numpad0', ctrl)], group: 'Zoom' },
  { id: 'zoom.100', label: '100%', combos: [k('Digit1', ctrl), k('Numpad1', ctrl)], group: 'Zoom' },
  { id: 'zoom.200', label: '200%', combos: [k('Digit2', ctrl), k('Numpad2', ctrl)], group: 'Zoom' },
  { id: 'zoom.400', label: '400%', combos: [k('Digit3', ctrl), k('Numpad3', ctrl)], group: 'Zoom' },
  { id: 'zoom.800', label: '800%', combos: [k('Digit4', ctrl), k('Numpad4', ctrl)], group: 'Zoom' },
  {
    id: 'zoom.in',
    label: 'Zoom in',
    combos: [k('Equal', ctrl), k('NumpadAdd', ctrl), k('Equal'), k('Equal', { shift: true }), k('NumpadAdd')],
    group: 'Zoom',
  },
  {
    id: 'zoom.out',
    label: 'Zoom out',
    combos: [k('Minus', ctrl), k('NumpadSubtract', ctrl), k('Minus'), k('Minus', { shift: true }), k('NumpadSubtract')],
    group: 'Zoom',
  },

  // RadiAnt Adjust image window ▾ (checked 2026-11-27): 0 Default window, 1 Full dynamic, 2–9 presets.
  { id: 'wl.default', label: 'Default window', combos: [k('Digit0'), k('Numpad0')], group: 'Image window' },
  { id: 'wl.full', label: 'Full dynamic', combos: [k('Digit1'), k('Numpad1')], group: 'Image window' },
  {
    id: 'wl.preset',
    label: 'Window presets (CT Abdomen … CT Lungs, MR [20/40] …)',
    combos: [2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [k(`Digit${n}`), k(`Numpad${n}`)]),
    group: 'Image window',
  },
  { id: 'view.invert', label: 'Negative', combos: [k('F11'), k('KeyI')], group: 'Image window' },
  { id: 'wl.custom', label: 'Custom window', combos: [k('F11', ctrl)], group: 'Image window' },
  { id: 'view.reset', label: 'Reset view (window, zoom, rotation)', combos: [k('KeyR')], group: 'Image', telerad: true },
  { id: 'view.keyImage', label: 'Mark key image', combos: [k('KeyK')], group: 'Image', telerad: true },

  { id: 'measure.timeIntensity', label: 'Generate time-intensity curve', combos: [k('KeyE', ctrlShift)], group: 'Edit measurements' },
  { id: 'panel.openMultiple', label: 'Open multiple series', combos: [k('F4')], group: 'Images and series' },
  { id: 'view.vr3d', label: '3D Volume Rendering', combos: [k('F3')], group: 'Images and series' },
  { id: 'mpr.coronal', label: 'Coronal', combos: [k('Digit1', { ctrl: true, alt: true }), k('Numpad1', { ctrl: true, alt: true })], group: 'Images and series' },
  { id: 'mpr.sagittal', label: 'Sagittal', combos: [k('Digit2', { ctrl: true, alt: true }), k('Numpad2', { ctrl: true, alt: true })], group: 'Images and series' },
  { id: 'mpr.axial', label: 'Axial', combos: [k('Digit3', { ctrl: true, alt: true }), k('Numpad3', { ctrl: true, alt: true })], group: 'Images and series' },
  { id: 'panel.splitSeries', label: 'Split series', combos: [k('F5', ctrl)], group: 'Images and series' },
  { id: 'panel.close', label: 'Close active panel', combos: [k('F4', ctrl)], group: 'Images and series' },
  { id: 'panel.closeAll', label: 'Close all panels', combos: [k('F4', { shift: true })], group: 'Images and series' },
  { id: 'annot.toggle', label: 'Annotations', combos: [k('F12')], group: 'Annotations' },
  { id: 'annot.crossRef', label: 'Cross reference lines', combos: [k('F12', ctrl)], group: 'Annotations' },
  { id: 'annot.hidePatient', label: 'Hide patient data', combos: [k('F12', { shift: true })], group: 'Annotations' },
  { id: 'annot.hideMeasurements', label: 'Hide measurements', combos: [k('F12', { alt: true })], group: 'Annotations' },
  // Ubuntu desktops open a terminal on Ctrl+Alt+T before the browser sees it: the menu entry works there.
  { id: 'annot.dicomTags', label: 'Show DICOM tags', combos: [k('KeyT', { ctrl: true, alt: true })], group: 'Annotations' },

  { id: 'file.worklist', label: 'Worklist', combos: [k('F8')], group: 'Print and help' },
  { id: 'file.export', label: 'Export images', combos: [k('KeyE', ctrl)], group: 'Print and help' },
  { id: 'file.print', label: 'Print', combos: [k('KeyP', ctrl)], group: 'Print and help' },
  { id: 'view.fullscreen', label: 'Full screen mode', combos: [k('KeyF')], group: 'Print and help' },
  // Ctrl+Alt+F2 / F3 switch to a text console on Linux desktops before the browser sees them: use Split screen ▾.
  { id: 'view.seriesBar', label: 'Series preview bar', combos: [k('F2', { ctrl: true, alt: true })], group: 'Print and help' },
  { id: 'view.toolbar', label: 'Toolbar and statusbar', combos: [k('F3', { ctrl: true, alt: true })], group: 'Print and help' },
  { id: 'view.distractionFree', label: 'Distraction free mode', combos: [k('Enter', { shift: true, alt: true })], group: 'Print and help' },
  { id: 'help.online', label: 'Online help', combos: [k('F1')], group: 'Print and help' },
  { id: 'help.shortcuts', label: 'Keyboard shortcuts', combos: [k('Slash', { shift: true })], group: 'Print and help', telerad: true },
]

/** Menu tables (RadiAnt order, '-' = separator). */
export const TRANSFORMATIONS_MENU: readonly (ShortcutId | '-')[] = [
  'transform.rotateCcw', 'transform.rotateCw', 'transform.rotate180', '-',
  'transform.flipH', 'transform.flipV', '-',
  'transform.clear',
]
/** Number key of a wl.preset key event ('Digit7' / 'Numpad7' → 7). */
export function presetKeyFromCode(code: string): number | null {
  const m = /^(?:Digit|Numpad)([2-9])$/.exec(code)
  return m ? Number(m[1]) : null
}

/** RadiAnt Browse series ▾ (entries Telerad has; Sorting and series groups come later). */
export const BROWSE_MENU: readonly (ShortcutId | '-')[] = [
  'nav.prevImage', 'nav.nextImage', 'nav.skipBack', 'nav.skipForward',
  'nav.prevSeries', 'nav.nextSeries', 'nav.firstSeries', 'nav.lastSeries',
]

/** Commands the viewer page handles (not a single pane). */
export const PAGE_COMMANDS: ReadonlySet<ShortcutId> = new Set<ShortcutId>([
  'file.worklist', 'file.export', 'view.fullscreen',
  'annot.toggle', 'annot.crossRef', 'annot.hidePatient', 'annot.hideMeasurements', 'annot.dicomTags',
  'measure.timeIntensity', 'panel.openMultiple', 'panel.splitSeries', 'mpr.coronal', 'mpr.sagittal', 'mpr.axial', 'view.vr3d', 'panel.close', 'panel.closeAll',
  'view.seriesBar', 'view.toolbar', 'view.distractionFree',
])

/** RadiAnt Annotations ▾ (Cross reference lines and Hide DICOM overlay come with their own cards). */
export const ANNOTATIONS_MENU: readonly (ShortcutId | '-')[] = [
  'annot.toggle', 'annot.crossRef', 'annot.hidePatient', 'annot.hideMeasurements', '-', 'annot.dicomTags',
]

export const ZOOM_MENU: readonly (ShortcutId | '-')[] = [
  'zoom.fill', '-', 'zoom.100', 'zoom.200', 'zoom.400', 'zoom.800', '-', 'zoom.in', 'zoom.out',
]

/**
 * RadiAnt keys for features that belong to other cards. Listed in the cheat sheet as "coming" so a
 * RadiAnt user sees the whole map; they do nothing yet.
 */
export const PLANNED_SHORTCUTS: readonly { keys: string; label: string; card: string }[] = [
]

const BY_ID = new Map(VIEWER_SHORTCUTS.map((s) => [s.id, s]))

export function getShortcut(id: ShortcutId): Shortcut {
  const s = BY_ID.get(id)
  if (!s) throw new Error(`unknown shortcut ${id}`)
  return s
}

/** RadiAnt's Measurements and tools ▾ order, limited to the tools Telerad has. */
export const MEASURE_TOOL_MENU: readonly ShortcutId[] = [
  'tool.length',
  'tool.ellipse',
  'tool.angle',
  'tool.cobb',
  'tool.probe',
]

/** RadiAnt 2026.1 Edit measurements › submenu, entry for entry ('-' = separator). */
export const EDIT_MEASUREMENTS_MENU: readonly (ShortcutId | '-')[] = [
  'measure.copySelected',
  'measure.copyAll',
  'measure.paste',
  'measure.duplicatePanels',
  'measure.duplicateSeries',
  '-',
  'measure.deleteSelected',
  'measure.deleteImage',
  'measure.deleteSeries',
  'measure.deleteVisible',
  '-',
  'measure.fontSmaller',
  'measure.fontLarger',
]

export type KeyLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

export const isMacPlatform = (): boolean =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')

/** Modifiers must match exactly; on macOS ⌘ (meta) counts as Ctrl. */
export function comboMatches(e: KeyLike, combo: KeyCombo, mac = isMacPlatform()): boolean {
  if (e.code !== combo.code) return false
  const ctrl = e.ctrlKey || (mac && e.metaKey)
  if (!mac && e.metaKey) return false
  return ctrl === Boolean(combo.ctrl) && e.shiftKey === Boolean(combo.shift) && e.altKey === Boolean(combo.alt)
}

export function findShortcut(e: KeyLike, mac = isMacPlatform()): Shortcut | undefined {
  return VIEWER_SHORTCUTS.find((s) => s.combos.some((c) => comboMatches(e, c, mac)))
}

const KEY_NAMES: Record<string, string> = {
  Delete: 'Del',
  Backslash: '\\',
  Slash: '/',
  Home: 'Home',
  End: 'End',
  Backspace: 'Backspace',
  Minus: '-',
  Equal: '+',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  BracketLeft: '[',
  BracketRight: ']',
  ArrowDown: 'Down',
  ArrowUp: 'Up',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  PageDown: 'Page down',
  PageUp: 'Page up',
  Space: 'Space',
}

function keyName(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return code.slice(6)
  return code
}

/** "Ctrl+Shift+Del" as RadiAnt writes it (modifier order Ctrl, Shift, Alt). macOS shows ⌘. */
export function comboText(combo: KeyCombo, mac = isMacPlatform()): string {
  if (combo.code === 'Slash' && combo.shift && !combo.ctrl && !combo.alt) return '?'
  const parts: string[] = []
  if (combo.ctrl) parts.push(mac ? '⌘' : 'Ctrl')
  if (combo.shift) parts.push('Shift')
  if (combo.alt) parts.push(mac ? '⌥' : 'Alt')
  parts.push(keyName(combo.code))
  return parts.join('+')
}

/** Text shown next to a menu entry / in a tooltip: the first combination of the shortcut. */
export function shortcutText(id: ShortcutId, mac = isMacPlatform()): string {
  const first = getShortcut(id).combos[0]
  return first ? comboText(first, mac) : ''
}

/** "Length (L)" style tooltip. */
export function shortcutTitle(id: ShortcutId, mac = isMacPlatform()): string {
  const s = getShortcut(id)
  return s.combos[0] ? `${s.label} (${comboText(s.combos[0], mac)})` : s.label
}

/** Pure: where ←/→/Home/End go in a list of `count` series (RadiAnt stops at the ends). */
export type SeriesStep = 'prev' | 'next' | 'first' | 'last'
export function seriesStepTarget(current: number, count: number, step: SeriesStep): number {
  if (count <= 0) return current
  switch (step) {
    case 'first': return 0
    case 'last': return count - 1
    case 'prev': return Math.max(0, current - 1)
    case 'next': return Math.min(count - 1, current + 1)
  }
}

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
  | 'tool.wwwc'
  | 'tool.zoom'
  | 'tool.pan'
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
  // view
  | 'view.next'
  | 'view.prev'
  | 'view.cine'
  | 'view.invert'
  | 'view.reset'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.fit'
  | 'view.rotateLeft'
  | 'view.rotateRight'
  | 'view.keyImage'

export type Shortcut = {
  id: ShortcutId
  /** Menu / tooltip text (RadiAnt wording where RadiAnt has the command). */
  label: string
  /** Any of these combinations triggers the command. The first one is shown in menus. */
  combos: KeyCombo[]
  /** Telerad addition with no RadiAnt equivalent (marked in menus). */
  telerad?: boolean
}

const k = (code: string, mods: Omit<KeyCombo, 'code'> = {}): KeyCombo => ({ code, ...mods })

export const VIEWER_SHORTCUTS: readonly Shortcut[] = [
  { id: 'tool.wwwc', label: 'Adjust image window', combos: [k('KeyW')] },
  { id: 'tool.zoom', label: 'Zoom', combos: [k('KeyZ')] },
  { id: 'tool.pan', label: 'Pan', combos: [k('KeyP')] },
  { id: 'tool.length', label: 'Length', combos: [k('KeyL')] },
  { id: 'tool.ellipse', label: 'Ellipse', combos: [k('KeyE')] },
  { id: 'tool.angle', label: 'Angle', combos: [k('KeyA')] },
  { id: 'tool.cobb', label: 'Cobb angle', combos: [k('KeyC')] },
  { id: 'tool.probe', label: 'HU probe', combos: [k('KeyH')], telerad: true },

  { id: 'measure.copySelected', label: 'Copy selected', combos: [k('KeyC', { ctrl: true })] },
  { id: 'measure.copyAll', label: 'Copy all', combos: [k('KeyC', { ctrl: true, shift: true })] },
  { id: 'measure.paste', label: 'Paste', combos: [k('KeyV', { ctrl: true })] },
  { id: 'measure.duplicatePanels', label: 'Duplicate in other panels', combos: [k('KeyD', { ctrl: true, shift: true })] },
  { id: 'measure.duplicateSeries', label: 'Duplicate in all images of the series', combos: [k('KeyD', { shift: true, alt: true })] },
  { id: 'measure.deleteSelected', label: 'Delete selected', combos: [k('Delete'), k('Backspace')] },
  { id: 'measure.deleteImage', label: 'Delete all in current image', combos: [k('Delete', { ctrl: true })] },
  { id: 'measure.deleteSeries', label: 'Delete all in current series', combos: [k('Delete', { ctrl: true, shift: true })] },
  { id: 'measure.deleteVisible', label: 'Delete in all visible panels', combos: [k('Delete', { shift: true })] },
  {
    id: 'measure.fontSmaller',
    label: 'Decrease font size',
    combos: [k('Minus', { ctrl: true, shift: true }), k('NumpadSubtract', { ctrl: true, shift: true })],
  },
  {
    id: 'measure.fontLarger',
    label: 'Increase font size',
    combos: [k('Equal', { ctrl: true, shift: true }), k('NumpadAdd', { ctrl: true, shift: true })],
  },

  { id: 'view.next', label: 'Next image', combos: [k('ArrowDown'), k('ArrowRight'), k('PageDown')] },
  { id: 'view.prev', label: 'Previous image', combos: [k('ArrowUp'), k('ArrowLeft'), k('PageUp')] },
  { id: 'view.cine', label: 'Play / pause cine', combos: [k('Space')] },
  { id: 'view.invert', label: 'Negative', combos: [k('KeyI')] },
  { id: 'view.reset', label: 'Reset view', combos: [k('KeyR')] },
  { id: 'view.zoomIn', label: 'Zoom in', combos: [k('Equal'), k('Equal', { shift: true }), k('NumpadAdd')] },
  { id: 'view.zoomOut', label: 'Zoom out', combos: [k('Minus'), k('Minus', { shift: true }), k('NumpadSubtract')] },
  { id: 'view.fit', label: 'Fit to window', combos: [k('Digit0'), k('Numpad0')] },
  { id: 'view.rotateLeft', label: 'Rotate left 90°', combos: [k('BracketLeft')] },
  { id: 'view.rotateRight', label: 'Rotate right 90°', combos: [k('BracketRight')] },
  { id: 'view.keyImage', label: 'Mark key image', combos: [k('KeyK')], telerad: true },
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
  Backspace: 'Backspace',
  Minus: '-',
  Equal: '+',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  BracketLeft: '[',
  BracketRight: ']',
  ArrowDown: '↓',
  ArrowUp: '↑',
  ArrowLeft: '←',
  ArrowRight: '→',
  PageDown: 'Page Down',
  PageUp: 'Page Up',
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
  const parts: string[] = []
  if (combo.ctrl) parts.push(mac ? '⌘' : 'Ctrl')
  if (combo.shift) parts.push('Shift')
  if (combo.alt) parts.push(mac ? '⌥' : 'Alt')
  parts.push(keyName(combo.code))
  return parts.join('+')
}

/** Text shown next to a menu entry / in a tooltip: the first combination of the shortcut. */
export function shortcutText(id: ShortcutId, mac = isMacPlatform()): string {
  return comboText(getShortcut(id).combos[0], mac)
}

/** "Length (L)" style tooltip. */
export function shortcutTitle(id: ShortcutId, mac = isMacPlatform()): string {
  const s = getShortcut(id)
  return `${s.label} (${comboText(s.combos[0], mac)})`
}

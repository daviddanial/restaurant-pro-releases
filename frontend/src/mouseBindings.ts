/**
 * Mouse buttons per tool, as RadiAnt DICOM Viewer 2026.1 does it (captures 04/04b, checked 2026-11-28):
 *
 *  - Five slots, each owned by exactly one drag tool; a tool may own several:
 *      left (yellow) = Browse series, middle (green) = Adjust image window, right (pink) = Zoom image,
 *      Shift+left (blue, "band2") = Pan image, Alt+left (purple, "band1") = the current measurement tool.
 *  - Left-click a tool icon or press its key → it gets left; right-click → right; middle-click → middle.
 *    The previous owner loses that slot. Shift/Alt slots stay where they are.
 *  - Ctrl+left-drag always adjusts the window; Ctrl+wheel zooms; wheel = next/previous image.
 *  - RadiAnt starts from these defaults on every restart; Telerad keeps changes for the browser session.
 */

export type Slot = 'left' | 'middle' | 'right' | 'band1' | 'band2'
export type DragTool = 'browse' | 'window' | 'pan' | 'zoom' | 'measure'
export type Bindings = Record<Slot, DragTool>

export const RADIANT_DEFAULTS: Readonly<Bindings> = {
  left: 'browse',
  middle: 'window',
  right: 'zoom',
  band1: 'measure',
  band2: 'pan',
}

/** Glyph colours, RadiAnt's code. */
export const SLOT_COLORS: Record<Slot, string> = {
  left: '#facc15', // yellow
  middle: '#22c55e', // green
  right: '#f472b6', // pink
  band1: '#a855f7', // purple
  band2: '#38bdf8', // blue
}

export const SLOT_NAMES: Record<Slot, string> = {
  left: 'left',
  middle: 'middle',
  right: 'right',
  band1: 'Alt+left',
  band2: 'Shift+left',
}

const SLOT_ORDER: Slot[] = ['left', 'middle', 'right', 'band1', 'band2']

/** Give `slot` to `tool` (the previous owner loses it). */
export function assign(b: Bindings, slot: Slot, tool: DragTool): Bindings {
  return b[slot] === tool ? b : { ...b, [slot]: tool }
}

export function slotsOf(b: Bindings, tool: DragTool): Slot[] {
  return SLOT_ORDER.filter((s) => b[s] === tool)
}

/** Screen-reader text, e.g. "Mouse: left, right". */
export function slotsText(b: Bindings, tool: DragTool): string {
  const s = slotsOf(b, tool)
  return s.length ? `Mouse: ${s.map((x) => SLOT_NAMES[x]).join(', ')}` : ''
}

/** Which slot a pointer press is: button 0/1/2 plus Shift/Alt; Ctrl+left is RadiAnt's fixed window drag. */
export function slotForPointer(e: { button: number; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey?: boolean }): Slot | 'ctrlWindow' | null {
  if (e.button === 0) {
    if (e.ctrlKey || e.metaKey) return 'ctrlWindow'
    if (e.altKey) return 'band1'
    if (e.shiftKey) return 'band2'
    return 'left'
  }
  if (e.shiftKey || e.altKey || e.ctrlKey) return null
  if (e.button === 1) return 'middle'
  if (e.button === 2) return 'right'
  return null
}

/** Toolbar button press → slot it assigns (left-click / key = left, middle-click = middle, right-click = right). */
export function slotForToolbarButton(button: number): 'left' | 'middle' | 'right' | null {
  return button === 0 ? 'left' : button === 1 ? 'middle' : button === 2 ? 'right' : null
}

/**
 * Browse drag speed: images per pixel grow with drag speed, like RadiAnt. Fitted with identical real
 * drags (10 steps, ~21 ms apart) in RadiAnt and Telerad: 10 / 100 / 200 px → 2 / 30 / 80 images.
 */
export function browseImagesPerPixel(pxPerSecond: number): number {
  const v = Math.min(Math.max(0, pxPerSecond), 3000)
  return 0.2 + 0.00021 * v
}

// ------------------------------------------------------------------ store (shared by all panes)

export type MeasureKind = 'length' | 'ellipse' | 'angle' | 'cobb' | 'probe'
export type MouseState = { bindings: Bindings; measure: MeasureKind }

const KEY = 'telerad.mouseBindings'
const VERSION = 1
const MEASURES: MeasureKind[] = ['length', 'ellipse', 'angle', 'cobb', 'probe']
const TOOLS: DragTool[] = ['browse', 'window', 'pan', 'zoom', 'measure']

export const DEFAULT_MOUSE: MouseState = { bindings: { ...RADIANT_DEFAULTS }, measure: 'length' }

export function loadMouseState(): MouseState {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(KEY) || 'null') as { v?: number; bindings?: Partial<Bindings>; measure?: string } | null
    if (!raw || raw.v !== VERSION || !raw.bindings) return DEFAULT_MOUSE
    const b = { ...RADIANT_DEFAULTS }
    for (const s of SLOT_ORDER) {
      const t = raw.bindings[s]
      if (t && TOOLS.includes(t)) b[s] = t
    }
    const measure = MEASURES.includes(raw.measure as MeasureKind) ? (raw.measure as MeasureKind) : 'length'
    return { bindings: b, measure }
  } catch {
    return DEFAULT_MOUSE
  }
}

let state: MouseState | null = null
const listeners = new Set<(s: MouseState) => void>()

export function getMouseState(): MouseState {
  if (!state) state = loadMouseState()
  return state
}

export function setMouseState(next: MouseState) {
  state = next
  try { window.sessionStorage.setItem(KEY, JSON.stringify({ v: VERSION, ...next })) } catch { /* blocked */ }
  for (const l of listeners) l(next)
}

export function subscribeMouseState(l: (s: MouseState) => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** Assign from a toolbar press or key: `tool` with an optional measurement kind. */
export function assignTool(slot: Slot, tool: DragTool, measure?: MeasureKind) {
  const cur = getMouseState()
  setMouseState({ bindings: assign(cur.bindings, slot, tool), measure: measure ?? cur.measure })
}

export function resetMouseButtons() {
  setMouseState({ bindings: { ...RADIANT_DEFAULTS }, measure: getMouseState().measure })
}

/** Test helper. */
export function _resetMouseStoreForTests() {
  state = null
  listeners.clear()
}

/**
 * RadiAnt 3D MPR "Thickness (H)" ▾ MPR · MIP · MinIP · Avg │ Next mode F2, per pane (RadiAnt 2026.1, P04 Liver_Delay,
 * 2026-12-01):
 *  - F2 on the active pane: MPR → MIP 10.0mm → MinIP 10.0mm → Avg 10.0mm → MPR; the other panes keep their mode.
 *  - The window does not change (MinIP keeps WL 90 / WW 190 [D]).
 *  - Thickness tool: drag up = thicker, down = thinner, linear: +60 px 10.0 → 12.7 mm, −200 px 12.7 → 3.6 mm
 *    (≈ 0.0455 mm per pixel = a tenth of the 0.457 mm pixel); down to nothing → "MPR"; dragging up again from MPR
 *    brings back the last projection (MinIP 4.6mm after 100 px).
 *  - The other panes show the slab as dashed lines; Ctrl+R (Reset scene) goes back to MPR.
 */

export type ThickMode = 'mpr' | 'mip' | 'minip' | 'avg'
export type Thickness = { mode: ThickMode; mm: number; last: Exclude<ThickMode, 'mpr'> }

export const DEFAULT_SLAB_MM = 10
export const MPR_THICKNESS: Thickness = { mode: 'mpr', mm: DEFAULT_SLAB_MM, last: 'mip' }

const ORDER: ThickMode[] = ['mpr', 'mip', 'minip', 'avg']
const NAMES: Record<ThickMode, string> = { mpr: 'MPR', mip: 'MIP', minip: 'MinIP', avg: 'Avg' }

/** Menu / keyboard: choose a mode (a projection keeps the pane's current slab, 10 mm by default). */
export function setThickMode(t: Thickness, mode: ThickMode): Thickness {
  if (mode === 'mpr') return { ...t, mode }
  return { mode, mm: t.mm > 0 ? t.mm : DEFAULT_SLAB_MM, last: mode }
}

/** F2: next mode in RadiAnt's order. */
export function nextThickMode(t: Thickness): Thickness {
  return setThickMode(t, ORDER[(ORDER.indexOf(t.mode) + 1) % ORDER.length])
}

/** Pane label as RadiAnt: "MPR", "MIP 10.0mm". */
export function thicknessLabel(t: Thickness): string {
  return t.mode === 'mpr' ? 'MPR' : `${NAMES[t.mode]} ${t.mm.toFixed(1)}mm`
}

/** Millimetres per screen pixel of the Thickness drag: a tenth of the volume's in-plane pixel. */
export function mmPerPixel(pixelMm: number): number {
  return (pixelMm > 0 ? pixelMm : 1) / 10
}

/**
 * Thickness drag by `dy` screen pixels (down positive) from the state at the drag start: up = thicker. Down to
 * nothing → MPR; up from MPR → the last projection, growing from zero.
 */
export function dragThickness(start: Thickness, dy: number, perPx: number): Thickness {
  const base = start.mode === 'mpr' ? 0 : start.mm
  const mm = Math.round((base - dy * perPx) * 10) / 10
  if (mm <= 0) return { ...start, mode: 'mpr', mm: start.mode === 'mpr' ? start.mm : DEFAULT_SLAB_MM }
  return { mode: start.mode === 'mpr' ? start.last : start.mode, mm, last: start.mode === 'mpr' ? start.last : start.mode as Thickness['last'] }
}

export const THICK_MENU: { mode: ThickMode; label: string }[] = ORDER.map((mode) => ({ mode, label: NAMES[mode] }))

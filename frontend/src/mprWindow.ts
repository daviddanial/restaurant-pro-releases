/**
 * RadiAnt 3D MPR window (MPR button, or MPR ▾ → 3D MPR), as RadiAnt 2026.1 does it (P04, 2026-11-30):
 *  - A separate window "3D MPR - <patient> - <study date time> - <series description>", 800 × 600, centred over the
 *    main window; move, resize, minimise, maximise, close. Not modal: the main window keeps working underneath.
 *  - Every MPR click opens a new window, also for a series that already has one. Esc does not close it.
 *
 * Telerad draws these windows inside the page; at most MAX_MPR_WINDOWS (each holds its own volume in memory).
 */

export const MPR_WINDOW_SIZE = { w: 800, h: 600 }
/** RadiAnt 3D VR window (F3): 640 × 480 at first. */
export const VR_WINDOW_SIZE = { w: 640, h: 480 }
export const MPR_WINDOW_MIN = { w: 360, h: 260 }
export const MAX_MPR_WINDOWS = 3
/** Part of a window that must stay reachable when dragged off the edge (title bar). */
const KEEP_VISIBLE = 80

export type Rect = { x: number; y: number; w: number; h: number }

/** Start rectangle: 800 × 600 centred over `area` (shrunk to fit a small screen), each next window a little lower. */
export function initialRect(area: Rect, index = 0, size = MPR_WINDOW_SIZE): Rect {
  const w = Math.min(size.w, Math.max(MPR_WINDOW_MIN.w, area.w - 16))
  const h = Math.min(size.h, Math.max(MPR_WINDOW_MIN.h, area.h - 16))
  const step = 24 * index
  return clampRect({ x: area.x + (area.w - w) / 2 + step, y: area.y + (area.h - h) / 2 + step, w, h }, area)
}

/** Keep the title bar reachable inside `area`, and the size at least the minimum. */
export function clampRect(r: Rect, area: Rect): Rect {
  const w = Math.max(MPR_WINDOW_MIN.w, r.w)
  const h = Math.max(MPR_WINDOW_MIN.h, r.h)
  const x = Math.min(Math.max(r.x, area.x - w + KEEP_VISIBLE), area.x + area.w - KEEP_VISIBLE)
  const y = Math.min(Math.max(r.y, area.y), area.y + area.h - 32)
  return { x, y, w, h }
}

/** RadiAnt window title (patient masked with Hide patient data): "3D MPR - …" / "3D VR - …". */
export function mprWindowTitle(patient: string, dateTime: string, series: string, kind: '3D MPR' | '3D VR' = '3D MPR'): string {
  return [kind, patient.replace(/\^+/g, ' ').trim(), dateTime, series.trim()].filter(Boolean).join(' - ')
}

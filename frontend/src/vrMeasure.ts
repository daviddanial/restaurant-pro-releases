/**
 * RadiAnt 3D VR window: Measurements and tools ▾ (Length L · Arrow Y), as RadiAnt 2026.1 (P04 Liver_Delay, 2026-12-01):
 *  - Press – drag – release draws; two single clicks draw nothing.
 *  - Length: green line, red + at the start, yellow + at the end, the value in yellow on a dark-red box at the end
 *    ("17.47 cm" across the iliac crests). Arrow: green line with a small head at the release point; selected: yellow
 *    dots at both ends.
 *  - Zoom, pan and window keep the measurements (the line zooms with the view); turning the view (3D rotate, roll,
 *    the views 1–6, Reset) removes them all. Delete removes the selected one.
 * The ends sit on the surface under the mouse: the first point along the viewing ray where the preset makes the
 * volume visible (MIP: the brightest point on the ray).
 */

export type V3 = [number, number, number]

/** Opacity of a preset curve ([value, opacity, …] points, sorted) at a value. */
export function opacityAt(points: number[][], v: number): number {
  if (!points.length) return 0
  if (v <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]
    if (v <= x1) {
      const [x0, y0] = points[i - 1]
      return x1 === x0 ? y1 : y0 + ((v - x0) * (y1 - y0)) / (x1 - x0)
    }
  }
  return points[points.length - 1][1]
}

/** Visible as soon as the preset gives this much opacity. */
export const SURFACE_OPACITY = 0.15

/**
 * Walk the ray start + t·dir (t = 0 … steps·step) and return the first visible point (VR) or the brightest point (MIP);
 * `sample` gives the voxel value at a point, or null outside the volume.
 */
export function pickOnRay(start: V3, dir: V3, step: number, steps: number, sample: (p: V3) => number | null, visible: ((v: number) => boolean) | 'max'): V3 | null {
  let best: V3 | null = null
  let bestV = -Infinity
  for (let n = 0; n <= steps; n++) {
    const p: V3 = [start[0] + dir[0] * step * n, start[1] + dir[1] * step * n, start[2] + dir[2] * step * n]
    const v = sample(p)
    if (v === null) continue
    if (visible === 'max') { if (v > bestV) { bestV = v; best = p } continue }
    if (visible(v)) return p
  }
  return best
}

export const distanceMm = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** "17.47 cm". */
export const lengthLabel = (mm: number) => `${(mm / 10).toFixed(2)} cm`

/** Distance from a point to a segment (screen pixels), for picking a measurement. */
export function distToSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** True when the view direction or its up has turned (measurements are removed, as RadiAnt). */
export function viewTurned(a: { dir: V3; up: V3 }, b: { dir: V3; up: V3 }, eps = 1e-4): boolean {
  const d = (x: V3, y: V3) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2])
  return d(a.dir, b.dir) > eps || d(a.up, b.up) > eps
}

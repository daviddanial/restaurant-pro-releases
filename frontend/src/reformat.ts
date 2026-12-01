/**
 * RadiAnt in-panel reformat (MPR ▾ Coronal Ctrl+Alt+1, Sagittal Ctrl+Alt+2, Axial Ctrl+Alt+3), pure rules.
 * Checked in RadiAnt 2026.1 on P04 Liver_Delay (512 rows × 732 columns, 0.457 mm), 2026-11-30:
 *  - The active panel is reformatted in place; the other panels and the header stay.
 *  - Coronal: one slice per pixel row (512), sagittal: one per column (732), opening on the middle slice
 *    (257/512, 367/732); overlay "T: 0.5mm" (the pixel size); S at the top of coronal and sagittal.
 *  - Axial (Ctrl+Alt+3) goes back to the original images at image 1 (from 61/239 → 1/239).
 *  - F2 does not change a reformatted panel. A single image (Topogram) greys the MPR button.
 */

export type ReformatPlane = 'coronal' | 'sagittal'

/** Patient direction letters (DICOM LPS): +x = L, +y = P, +z = S. */
const LETTERS: [string, string][] = [['L', 'R'], ['P', 'A'], ['S', 'I']]

/**
 * Edge letters of a view: for each screen edge, the patient direction pointing there. `toCanvas` maps a world
 * point to canvas pixels (y down); measured on screen, so flips and any camera are handled.
 */
export function orientationLetters(focal: number[], toCanvas: (p: number[]) => number[]): { top: string; bottom: string; left: string; right: string } {
  const o = toCanvas(focal)
  const deltas = [0, 1, 2].map((axis) => {
    const p = [...focal]
    p[axis] += 10
    const c = toCanvas(p)
    return [c[0] - o[0], c[1] - o[1]]
  })
  // The screen direction in patient space: component per axis ∝ how far that axis moves along it on screen.
  // Letters of every axis with at least a quarter of the direction, largest first ("AS" for a view turned 45°).
  const pick = (k: 0 | 1, sign: 1 | -1) => {
    const comps = deltas.map((d) => d[k] * sign)
    const len = Math.hypot(...comps)
    if (len < 1e-6) return ''
    return comps
      .map((v, axis) => ({ axis, v: v / len }))
      .filter((c) => Math.abs(c.v) >= 0.25)
      .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
      .map((c) => (c.v > 0 ? LETTERS[c.axis][0] : LETTERS[c.axis][1]))
      .join('')
  }
  return { right: pick(0, 1), left: pick(0, -1), bottom: pick(1, 1), top: pick(1, -1) }
}

/**
 * Distance between reformatted slices: the volume spacing along the volume axis closest to the view normal
 * (`direction` = 3 row-major axis vectors, `spacing` per axis). RadiAnt shows it as "T: 0.5mm".
 */
export function sliceSpacingAlong(direction: number[], spacing: number[], normal: number[]): number | null {
  if (direction.length < 9 || spacing.length < 3 || normal.length < 3) return null
  let best = -1
  let bestV = 0
  for (let a = 0; a < 3; a++) {
    const v = Math.abs(direction[a * 3] * normal[0] + direction[a * 3 + 1] * normal[1] + direction[a * 3 + 2] * normal[2])
    if (v > bestV) { bestV = v; best = a }
  }
  return best < 0 ? null : spacing[best]
}

/** MPR ▾ entries and Ctrl+Alt+1/2/3 need a volume: several single-frame images with positions. */
export function canReformat(instances: { numberOfFrames?: number | null; imagePositionPatient?: number[] | null }[]): boolean {
  const singles = instances.filter((i) => (i.numberOfFrames || 1) <= 1 && i.imagePositionPatient && i.imagePositionPatient.length >= 3)
  return singles.length >= 2
}

/**
 * Camera for a reformat along the volume's own axes (RadiAnt: one slice per pixel row / column, so a slightly
 * tilted acquisition still gives 512 coronal slices for 512 rows). Starts from Cornerstone's coronal / sagittal
 * view (normal [0,-1,0] / [1,0,0], up +z) and snaps normal and up to the nearest volume axes, same sign.
 */
export function volumeAlignedOrientation(direction: number[], plane: ReformatPlane): { viewPlaneNormal: [number, number, number]; viewUp: [number, number, number] } | null {
  if (direction.length < 9) return null
  const axes = [0, 1, 2].map((a) => [direction[a * 3], direction[a * 3 + 1], direction[a * 3 + 2]])
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const nearest = (target: number[], skip: number) => {
    let best = -1
    let bestV = 0
    axes.forEach((ax, i) => {
      if (i === skip) return
      const v = Math.abs(dot(ax, target))
      if (v > bestV) { bestV = v; best = i }
    })
    if (best < 0) return null
    const s = Math.sign(dot(axes[best], target)) || 1
    return { index: best, vec: axes[best].map((v) => v * s) as [number, number, number] }
  }
  const n = nearest(plane === 'coronal' ? [0, -1, 0] : [1, 0, 0], -1)
  if (!n) return null
  const up = nearest([0, 0, 1], n.index)
  if (!up) return null
  return { viewPlaneNormal: n.vec, viewUp: up.vec }
}

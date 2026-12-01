/**
 * RadiAnt "Cross reference lines" (Annotations ▾, Ctrl+F12, on by default), as RadiAnt 2026.1 draws them (P04,
 * 2026-12-01):
 *  - Only the ACTIVE panel's current image is drawn, as a dark-yellow line (#ceb606) in every other panel whose image
 *    plane it cuts (axial active → a line across the Topogram; Topogram active → a line across the axial).
 *  - The line spans the active image's extent (an axial line on the Topogram is as wide as the axial field of view).
 *  - Parallel planes: no line. Works with in-panel reformats both ways (coronal reformat active → line on the axial).
 */

export type V3 = [number, number, number]

/** An image as a rectangle in patient space. */
export type ImagePlane = {
  /** Top-left corner (DICOM ImagePositionPatient of the first pixel). */
  origin: V3
  /** Unit vector along a row (to the right on screen), and down a column. */
  row: V3
  col: V3
  /** Extent in mm along row and col. */
  width: number
  height: number
  frameOfReferenceUid?: string | null
  studyUid?: string | null
}

export const CROSS_REF_COLOR = '#ceb606'

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

export function planeNormal(p: Pick<ImagePlane, 'row' | 'col'>): V3 {
  return norm(cross(p.row, p.col))
}

/** Same patient space: same frame of reference, or the same study when either is unknown. */
export function sameSpace(a: ImagePlane, b: ImagePlane): boolean {
  if (a.frameOfReferenceUid && b.frameOfReferenceUid) return a.frameOfReferenceUid === b.frameOfReferenceUid
  return Boolean(a.studyUid && a.studyUid === b.studyUid)
}

/**
 * Where the source image rectangle cuts the target plane (point + normal): the two end points, or null when the
 * planes are parallel or the rectangle does not reach the plane.
 */
export function crossSegment(src: ImagePlane, targetPoint: V3, targetNormal: V3): [V3, V3] | null {
  const n = norm(targetNormal)
  if (Math.abs(dot(planeNormal(src), n)) > 0.99) return null
  const corners: V3[] = [
    src.origin,
    add(src.origin, scale(src.row, src.width)),
    add(add(src.origin, scale(src.row, src.width)), scale(src.col, src.height)),
    add(src.origin, scale(src.col, src.height)),
  ]
  const d = corners.map((c) => dot(sub(c, targetPoint), n))
  const pts: V3[] = []
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    const da = d[i]
    const db = d[(i + 1) % 4]
    if (da === 0) pts.push(a)
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db)
      pts.push(add(a, scale(sub(b, a), t)))
    }
  }
  if (pts.length < 2) return null
  // The two points furthest apart (a corner on the plane can be counted twice).
  let best: [V3, V3] = [pts[0], pts[1]]
  let bestD = -1
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dd = Math.hypot(...sub(pts[i], pts[j]))
      if (dd > bestD) { bestD = dd; best = [pts[i], pts[j]] }
    }
  }
  return bestD > 1e-6 ? best : null
}

/** An image plane from Cornerstone's imagePlaneModule (null when the image has no geometry). */
export function planeFromModule(m: {
  imagePositionPatient?: number[]
  rowCosines?: number[]
  columnCosines?: number[]
  columnPixelSpacing?: number | null
  rowPixelSpacing?: number | null
  columns?: number
  rows?: number
  frameOfReferenceUID?: string
} | undefined, studyUid?: string | null): ImagePlane | null {
  if (!m?.imagePositionPatient || !m.rowCosines || !m.columnCosines || !m.columns || !m.rows) return null
  const colSpacing = m.columnPixelSpacing || 1
  const rowSpacing = m.rowPixelSpacing || 1
  return {
    origin: [m.imagePositionPatient[0], m.imagePositionPatient[1], m.imagePositionPatient[2]],
    row: norm(m.rowCosines.slice(0, 3) as V3),
    col: norm(m.columnCosines.slice(0, 3) as V3),
    width: m.columns * colSpacing,
    height: m.rows * rowSpacing,
    frameOfReferenceUid: m.frameOfReferenceUID ?? null,
    studyUid: studyUid ?? null,
  }
}

/**
 * The slice a volume view shows, as a rectangle: through `focal`, along the screen axes, as large as the volume's
 * corners projected on them (a reformat's image covers the whole volume).
 */
export function planeFromView(focal: V3, viewUp: V3, viewPlaneNormal: V3, volumeCorners: V3[], extra: Pick<ImagePlane, 'frameOfReferenceUid' | 'studyUid'> = {}): ImagePlane | null {
  if (!volumeCorners.length) return null
  const up = norm(viewUp)
  const right = norm(cross(up, viewPlaneNormal))
  const down = scale(up, -1)
  const us = volumeCorners.map((c) => dot(sub(c, focal), right))
  const vs = volumeCorners.map((c) => dot(sub(c, focal), down))
  const u0 = Math.min(...us)
  const v0 = Math.min(...vs)
  return {
    origin: add(add(focal, scale(right, u0)), scale(down, v0)),
    row: right,
    col: down,
    width: Math.max(...us) - u0,
    height: Math.max(...vs) - v0,
    ...extra,
  }
}

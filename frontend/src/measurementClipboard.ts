/**
 * Viewer clipboard for measurements (Edit measurements › Copy selected Ctrl+C, Copy all Ctrl+Shift+C,
 * Paste Ctrl+V), as RadiAnt 2026.1 does it (checked on P04, 2026-11-28):
 *
 *  - Paste goes onto the image the active pane shows now (no jump to another slice), each copy with its
 *    own values. Pasting twice gives two copies.
 *  - Same study, parallel planes: same patient position, projected on that slice. Another orientation
 *    (axial → sagittal reformat) or another study: same pixel position — RadiAnt pastes there too.
 *  - Never the system clipboard (no patient data leaves the viewer); kept for the tab session and
 *    cleared at logout.
 */

export type Vec3 = [number, number, number]

export type ClipItem = {
  toolName: string
  /** Annotation metadata without the image reference (tool settings, FoR…). */
  metadata: Record<string, unknown>
  /** Annotation handles (text box etc.) without the points. */
  handles: Record<string, unknown>
  label: string
  world: Vec3[]
  /** Same points in source image pixels (column, row) for pixel-position paste. */
  image: [number, number][]
  studyUid: string
  normal: Vec3 | null
}

export type PasteTarget = {
  studyUid: string
  normal: Vec3 | null
  /** A point on the target image plane (ImagePositionPatient). */
  origin: Vec3 | null
  /** Pixel → world on the target image. */
  imageToWorld: (ij: [number, number]) => Vec3
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function parallel(a: Vec3 | null, b: Vec3 | null): boolean {
  return Boolean(a && b && Math.abs(dot(a, b)) > 0.99)
}

/** Where a copied measurement's points go on the target image. */
export function placePoints(item: ClipItem, target: PasteTarget): Vec3[] {
  const n = target.normal
  const o = target.origin
  if (item.studyUid === target.studyUid && n && o && parallel(item.normal, n)) {
    // Same patient position, moved onto the target slice plane.
    return item.world.map((p) => {
      const d = dot([p[0] - o[0], p[1] - o[1], p[2] - o[2]], n)
      return [p[0] - d * n[0], p[1] - d * n[1], p[2] - d * n[2]] as Vec3
    })
  }
  return item.image.map((ij) => target.imageToWorld(ij))
}

// ------------------------------------------------------------------ store (tab session)

const KEY = 'telerad.measureClipboard'
let items: ClipItem[] | null = null
const listeners = new Set<() => void>()

export function getClipboard(): ClipItem[] {
  if (items == null) {
    try {
      const raw = JSON.parse(window.sessionStorage.getItem(KEY) || '[]') as unknown
      items = Array.isArray(raw) ? (raw as ClipItem[]) : []
    } catch {
      items = []
    }
  }
  return items
}

export function setClipboard(next: ClipItem[]) {
  items = next
  try { window.sessionStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage blocked */ }
  for (const l of listeners) l()
}

export function clearMeasureClipboard() {
  items = []
  try { window.sessionStorage.removeItem(KEY) } catch { /* ignore */ }
  for (const l of listeners) l()
}

export function subscribeClipboard(l: () => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** Test helper. */
export function _resetClipboardForTests() {
  items = null
  listeners.clear()
}

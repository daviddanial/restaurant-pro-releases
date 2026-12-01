/**
 * RadiAnt 3D VR Scalpel (S), as RadiAnt 2026.1 (P04 Liver_Delay, 2026-12-01):
 *  - Drag on the 3D view draws a closed area (green, translucent, bright green edge); a bar at the bottom centre offers
 *    Cut inside (Del) · Cut outside (Enter) · Clear area (Esc).
 *  - A cut removes the volume through the whole depth along the viewing direction (seen from the side: a tunnel).
 *  - Scalpel ▾: Restore volume Ctrl+Alt+0 │ Undo Ctrl+Z · Redo Ctrl+Y · Clear history Ctrl+Shift+Alt+Z.
 *  - Reset scene (Ctrl+R) brings the whole volume back, as a step of the history: Ctrl+Z after it brings the cut
 *    back, Ctrl+Y restores again.
 */

export type Pt = [number, number]

/** A cut: the area as a mask over the view (w × h, 1 = inside) and the voxel → view mapping at that moment. */
export type Cut = {
  mode: 'inside' | 'outside'
  mask: Uint8Array
  w: number
  h: number
  /** View x / y of voxel (i, j, k) = o + i·di + j·dj + k·dk (parallel projection). */
  proj: { o: Pt; di: Pt; dj: Pt; dk: Pt }
}

/** `restore`: the whole volume (Restore volume, Reset scene), or a 3D snapshot's cuts. */
export type Step = { kind: 'cut'; cut: Cut } | { kind: 'restore'; cuts?: Cut[] }
/** Undo history: `base` cuts (kept by Clear history), the steps, and how many of them are in effect. */
export type ScalpelHistory = { base: Cut[]; steps: Step[]; n: number }

export const EMPTY_HISTORY: ScalpelHistory = { base: [], steps: [], n: 0 }

/** The cuts in effect: after the last Restore, or the base cuts plus the cuts so far. */
export function activeCuts(h: ScalpelHistory): Cut[] {
  const done = h.steps.slice(0, h.n)
  let from = -1
  done.forEach((s, i) => { if (s.kind === 'restore') from = i })
  const cuts = done.slice(from + 1).flatMap((s) => (s.kind === 'cut' ? [s.cut] : []))
  if (from < 0) return [...h.base, ...cuts]
  const r = done[from]
  return [...(r.kind === 'restore' ? r.cuts ?? [] : []), ...cuts]
}

/** A new step (drops what could be redone). */
export function pushStep(h: ScalpelHistory, s: Step): ScalpelHistory {
  return { base: h.base, steps: [...h.steps.slice(0, h.n), s], n: h.n + 1 }
}
export const canUndo = (h: ScalpelHistory) => h.n > 0
export const canRedo = (h: ScalpelHistory) => h.n < h.steps.length
export const undo = (h: ScalpelHistory): ScalpelHistory => (canUndo(h) ? { ...h, n: h.n - 1 } : h)
export const redo = (h: ScalpelHistory): ScalpelHistory => (canRedo(h) ? { ...h, n: h.n + 1 } : h)
/** Clear history: the volume stays as it is, nothing left to undo or redo. */
export const clearHistory = (h: ScalpelHistory): ScalpelHistory => ({ base: activeCuts(h), steps: [], n: 0 })

/** The area as a mask over a w × h view (pixel centres, even–odd rule). */
export function polygonMask(poly: Pt[], w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h)
  if (poly.length < 3) return mask
  const xs: number[] = []
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5
    xs.length = 0
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const [x1, y1] = poly[a]
      const [x2, y2] = poly[b]
      if ((y1 > cy) !== (y2 > cy)) xs.push(x1 + ((cy - y1) * (x2 - x1)) / (y2 - y1))
    }
    xs.sort((p, q) => p - q)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5))
      const to = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5))
      if (to >= from) mask.fill(1, y * w + from, y * w + to + 1)
    }
  }
  return mask
}

/**
 * Apply a cut to one slice (k) of the volume data (i fastest, then j): voxels whose view position is inside the area
 * (Cut inside) or outside it (Cut outside) get `fill`. Returns whether anything changed.
 */
export function cutSlice(slice: { [n: number]: number; length: number }, nx: number, ny: number, k: number, cut: Cut, fill: number): boolean {
  const { o, di, dj, dk } = cut.proj
  const { mask, w, h } = cut
  const inside = cut.mode === 'inside'
  let changed = false
  for (let j = 0; j < ny; j++) {
    let x = o[0] + j * dj[0] + k * dk[0]
    let y = o[1] + j * dj[1] + k * dk[1]
    const row = j * nx
    for (let i = 0; i < nx; i++, x += di[0], y += di[1]) {
      const px = Math.floor(x)
      const py = Math.floor(y)
      const hit = px >= 0 && py >= 0 && px < w && py < h && mask[py * w + px] === 1
      if (hit === inside && slice[row + i] !== fill) { slice[row + i] = fill; changed = true }
    }
  }
  return changed
}

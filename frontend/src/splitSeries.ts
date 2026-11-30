/**
 * RadiAnt "Split series" (Ctrl+F5, Split screen ▾), as RadiAnt 2026.1 does it (checked 2026-11-30 on the synthetic
 * study from capture 07g: TWO STACKS, TWO ORIENT, TWO PHASES, NORMAL, DWI LIKE):
 *
 *  - One part per orientation (in order of first appearance); inside an orientation, a slice position that occurs
 *    k times gives k parts: part 1 = the first image at each position, part 2 = the second, … (series order kept).
 *    TWO STACKS 120 → 70 + 50; DWI 3 × 20 → b0, b500, b1000; 50 axial + 30 coronal → 50 + 30.
 *  - Part 1 replaces the active panel where it is; the other parts are added after the last panel; the last part
 *    is active. No dialog, no header suffix ("… - DWI LIKE" on every part).
 *  - Each part opens at its image lowest along the slice normal (TWO STACKS 70/70 and 50/50, DWI 20/20,
 *    coronal part 1/30 since y rises along it). A series that does not split (NORMAL) only jumps to that image;
 *    the menu entry stays enabled (2026.1).
 */

type Vec3 = [number, number, number]
export type SplitInstance = {
  imagePositionPatient?: number[] | null
  imageOrientationPatient?: number[] | null
}

const round = (v: number) => Math.round(v * 100) / 100

function normalOf(iop: number[] | null | undefined): Vec3 | null {
  if (!iop || iop.length < 6) return null
  const [r0, r1, r2, c0, c1, c2] = iop
  const n: Vec3 = [r1 * c2 - r2 * c1, r2 * c0 - r0 * c2, r0 * c1 - r1 * c0]
  const len = Math.hypot(...n)
  return len > 1e-9 ? [n[0] / len, n[1] / len, n[2] / len] : null
}

const orientKey = (iop: number[] | null | undefined) => (iop && iop.length >= 6 ? iop.slice(0, 6).map((v) => round(v)).join(',') : '?')
const posKey = (ipp: number[] | null | undefined) => (ipp && ipp.length >= 3 ? ipp.slice(0, 3).map((v) => round(v)).join(',') : null)

/** Instance indices (series order) of each part. One part (the whole series) when nothing repeats. */
export function splitParts(instances: SplitInstance[]): number[][] {
  const groups = new Map<string, number[]>()
  instances.forEach((inst, i) => {
    const k = orientKey(inst.imageOrientationPatient)
    const g = groups.get(k)
    if (g) g.push(i)
    else groups.set(k, [i])
  })
  const parts: number[][] = []
  for (const idxs of groups.values()) {
    const seen = new Map<string, number>()
    const byRepeat: number[][] = []
    for (const i of idxs) {
      const k = posKey(instances[i].imagePositionPatient)
      // No position: cannot tell repeats apart, keep with the first part.
      const n = k == null ? 0 : (seen.get(k) ?? 0)
      if (k != null) seen.set(k, n + 1)
      ;(byRepeat[n] ??= []).push(i)
    }
    parts.push(...byRepeat.filter((p) => p?.length))
  }
  return parts.length ? parts : [instances.map((_, i) => i)]
}

/** Index within `part` of the image lowest along the slice normal (first on ties); null without positions. */
export function lowestImage(instances: SplitInstance[], part: number[]): number | null {
  let best: number | null = null
  let bestV = Infinity
  part.forEach((i, k) => {
    const inst = instances[i]
    const n = normalOf(inst.imageOrientationPatient)
    const p = inst.imagePositionPatient
    if (!n || !p || p.length < 3) return
    const v = round(p[0] * n[0] + p[1] * n[1] + p[2] * n[2])
    if (v < bestV) { bestV = v; best = k }
  })
  return best
}

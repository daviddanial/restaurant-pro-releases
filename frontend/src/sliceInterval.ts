/**
 * RadiAnt "The slice interval is not regular" check (3D MPR and 3D VR), as RadiAnt 2026.1 does it
 * (P04 NC, 2.0 mm slices, tested 2026-11-29):
 *   largest gap 3.0 mm (1.5×) or 4.0 mm (2×, one slice missing) → no warning;
 *   5.0 mm (2.5×), 6.0 mm (3×), 12.0 mm (6×) → warning.
 * Uneven gaps without a large one (3.0 + 1.0 mm) → no warning.
 * So: warn when the largest gap is more than twice the usual (median) gap.
 */

type Positioned = { imagePositionPatient?: number[] | null; imageOrientationPatient?: number[] | null }

export const SLICE_INTERVAL_WARNING = 'The slice interval is not regular. The distortion in presentation and measurements may be present.'

/** Gaps (mm) between consecutive slice positions along the slice normal, in position order. */
export function sliceGaps(instances: Positioned[]): number[] {
  const withPos = instances.filter((i) => Array.isArray(i.imagePositionPatient) && i.imagePositionPatient.length >= 3)
  if (withPos.length < 2) return []
  const o = withPos.find((i) => Array.isArray(i.imageOrientationPatient) && i.imageOrientationPatient.length >= 6)?.imageOrientationPatient
  // Slice normal = row × column direction; without an orientation, use the z axis.
  const n = o
    ? [o[1] * o[5] - o[2] * o[4], o[2] * o[3] - o[0] * o[5], o[0] * o[4] - o[1] * o[3]]
    : [0, 0, 1]
  const d = withPos
    .map((i) => {
      const p = i.imagePositionPatient as number[]
      return p[0] * n[0] + p[1] * n[1] + p[2] * n[2]
    })
    .sort((a, b) => a - b)
  const gaps: number[] = []
  for (let k = 1; k < d.length; k++) {
    const g = d[k] - d[k - 1]
    if (g > 1e-3) gaps.push(g) // same position twice (e.g. frames) is not a gap
  }
  return gaps
}

export function median(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** True when the largest gap is more than twice the median gap (RadiAnt's behaviour above). */
export function isSliceIntervalIrregular(instances: Positioned[]): boolean {
  const gaps = sliceGaps(instances)
  if (gaps.length < 2) return false
  const med = median(gaps)
  return med > 0 && Math.max(...gaps) > 2 * med + 1e-3
}

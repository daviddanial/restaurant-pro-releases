import { describe, expect, it } from 'vitest'
import { isSliceIntervalIrregular, median, sliceGaps } from '../sliceInterval'

const AXIAL = [1, 0, 0, 0, 1, 0]
/** z positions → instances (shuffled order on purpose: positions decide, not instance order). */
const series = (zs: number[], orientation: number[] | null = AXIAL) =>
  [...zs].reverse().map((z) => ({ imagePositionPatient: [-150, -150, z], imageOrientationPatient: orientation }))
const regular = (n: number, step = 2) => Array.from({ length: n }, (_, i) => i * step)
const without = (zs: number[], ...idx: number[]) => zs.filter((_, i) => !idx.includes(i))

describe('slice interval check (RadiAnt 2026.1 on P04, 2.0 mm)', () => {
  it('regular series → no warning', () => {
    expect(isSliceIntervalIrregular(series(regular(239)))).toBe(false)
  })
  it('one slice missing (4.0 mm = 2×) → no warning, like RadiAnt', () => {
    expect(isSliceIntervalIrregular(series(without(regular(239), 119)))).toBe(false)
  })
  it('5.0 mm (2.5×), 6.0 mm (3×), 12.0 mm (6×) → warning, like RadiAnt', () => {
    const z = regular(239)
    const gap25 = without(z, 119).map((v, i) => (i === 119 ? v + 1 : v))
    expect(isSliceIntervalIrregular(series(gap25))).toBe(true)
    expect(isSliceIntervalIrregular(series(without(z, 119, 120)))).toBe(true)
    expect(isSliceIntervalIrregular(series(without(z, 119, 120, 121, 122, 123)))).toBe(true)
  })
  it('one slice moved by 1.0 mm (gaps 3.0 + 1.0) → no warning, like RadiAnt', () => {
    const z = regular(239).map((v, i) => (i === 119 ? v + 1 : v))
    expect(isSliceIntervalIrregular(series(z))).toBe(false)
  })
  it('works along the slice normal (sagittal) and ignores repeated positions', () => {
    const sag = [0, 1, 0, 0, 0, -1]
    const xs = without(regular(40, 3), 20, 21)
    const inst = xs.map((x) => ({ imagePositionPatient: [x, 0, 0], imageOrientationPatient: sag }))
    expect(isSliceIntervalIrregular(inst)).toBe(true)
    const dup = series([0, 0, 2, 2, 4, 4, 6, 6])
    expect(sliceGaps(dup)).toEqual([2, 2, 2])
    expect(isSliceIntervalIrregular(dup)).toBe(false)
  })
  it('too few slices or no positions → no warning', () => {
    expect(isSliceIntervalIrregular([])).toBe(false)
    expect(isSliceIntervalIrregular(series([0, 10]))).toBe(false)
    expect(isSliceIntervalIrregular([{ imagePositionPatient: null }, { imagePositionPatient: null }])).toBe(false)
  })
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 10])).toBe(2.5)
  })
})

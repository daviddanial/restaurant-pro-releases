import { describe, expect, it } from 'vitest'
import { distToSegment, distanceMm, lengthLabel, opacityAt, pickOnRay, viewTurned, type V3 } from '../vrMeasure'

describe('3D VR measurements (RadiAnt)', () => {
  it('opacity follows the preset curve', () => {
    const pts = [[-1000, 0], [100, 0], [300, 0.8], [3000, 0.8]]
    expect(opacityAt(pts, -2000)).toBe(0)
    expect(opacityAt(pts, 200)).toBeCloseTo(0.4)
    expect(opacityAt(pts, 5000)).toBe(0.8)
  })

  it('the end sits on the first visible point along the ray; MIP on the brightest', () => {
    // A "bone" slab at y 40…60 inside air; the ray comes from y = 0 along +y.
    const sample = (p: V3) => (p[1] < 0 || p[1] > 100 ? null : p[1] >= 40 && p[1] <= 60 ? 1000 - Math.abs(p[1] - 50) : -1000)
    const hit = pickOnRay([5, 0, 5], [0, 1, 0], 1, 100, sample, (v) => v > 300)
    expect(hit?.[1]).toBe(40)
    expect(pickOnRay([5, 0, 5], [0, 1, 0], 1, 100, sample, 'max')?.[1]).toBe(50)
    expect(pickOnRay([5, 0, 5], [0, 1, 0], 1, 100, () => -1000, (v) => v > 300)).toBeNull()
  })

  it('length label in cm with two decimals, as "17.47 cm"', () => {
    expect(lengthLabel(distanceMm([0, 0, 0], [174.7, 0, 0]))).toBe('17.47 cm')
  })

  it('picking near the line; turning the view is detected', () => {
    expect(distToSegment([5, 3], [0, 0], [10, 0])).toBe(3)
    const v = { dir: [0, 1, 0] as V3, up: [0, 0, 1] as V3 }
    expect(viewTurned(v, { ...v })).toBe(false)
    expect(viewTurned(v, { dir: [0.1, 0.995, 0], up: [0, 0, 1] })).toBe(true)
  })
})

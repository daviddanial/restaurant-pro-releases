import { describe, expect, it } from 'vitest'
import { crossSegment, planeFromModule, planeFromView, planeNormal, sameSpace, type ImagePlane, type V3 } from '../crossRef'

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))

// An axial image 300 × 200 mm at z = −50, and a coronal Topogram at y = 0 (400 × 500 mm).
const axial: ImagePlane = { origin: [-150, -100, -50], row: [1, 0, 0], col: [0, 1, 0], width: 300, height: 200, frameOfReferenceUid: 'F', studyUid: 'S' }
const topogram: ImagePlane = { origin: [-200, 0, 100], row: [1, 0, 0], col: [0, 0, -1], width: 400, height: 500, frameOfReferenceUid: 'F', studyUid: 'S' }

describe('cross reference lines (RadiAnt)', () => {
  it('axial active → a line on the Topogram as wide as the axial image', () => {
    const seg = crossSegment(axial, topogram.origin, planeNormal(topogram))!
    const xs = seg.map((p) => p[0]).sort((a, b) => a - b)
    close(xs, [-150, 150])
    seg.forEach((p) => { expect(p[1]).toBeCloseTo(0, 6); expect(p[2]).toBeCloseTo(-50, 6) })
  })

  it('Topogram active → a line across the axial image (its own width)', () => {
    const seg = crossSegment(topogram, axial.origin, planeNormal(axial))!
    const xs = seg.map((p) => p[0]).sort((a, b) => a - b)
    close(xs, [-200, 200])
  })

  it('parallel planes or out of reach: no line', () => {
    expect(crossSegment(axial, [0, 0, 10], [0, 0, 1])).toBeNull()
    const farTopo = { ...topogram, origin: [-200, 0, 100] as V3, height: 100 }
    expect(crossSegment(farTopo, axial.origin, planeNormal(axial))).toBeNull()
  })

  it('same patient space: frame of reference, else study', () => {
    expect(sameSpace(axial, topogram)).toBe(true)
    expect(sameSpace(axial, { ...topogram, frameOfReferenceUid: 'G' })).toBe(false)
    expect(sameSpace({ ...axial, frameOfReferenceUid: null }, { ...topogram, frameOfReferenceUid: null })).toBe(true)
    expect(sameSpace({ ...axial, frameOfReferenceUid: null, studyUid: 'A' }, { ...topogram, frameOfReferenceUid: null, studyUid: 'B' })).toBe(false)
  })

  it('image plane from Cornerstone metadata (pixel spacing × size)', () => {
    const p = planeFromModule({ imagePositionPatient: [1, 2, 3], rowCosines: [1, 0, 0], columnCosines: [0, 1, 0], columnPixelSpacing: 0.5, rowPixelSpacing: 0.5, columns: 512, rows: 400 }, 'S')!
    expect([p.width, p.height]).toEqual([256, 200])
    expect(planeFromModule(undefined)).toBeNull()
  })

  it('a reformat view covers the whole volume through its focal point', () => {
    const corners: V3[] = []
    for (const x of [0, 100]) for (const y of [0, 50]) for (const z of [0, 80]) corners.push([x, y, z])
    const p = planeFromView([50, 25, 40], [0, 0, 1], [0, -1, 0], corners)!
    expect(p.width).toBeCloseTo(100, 6)
    expect(p.height).toBeCloseTo(80, 6)
    close(planeNormal(p).map(Math.abs), [0, 1, 0])
  })
})

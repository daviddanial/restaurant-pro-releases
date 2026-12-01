import { describe, expect, it } from 'vitest'
import { canReformat, orientationLetters, sliceSpacingAlong, volumeAlignedOrientation } from '../reformat'

/** A camera looking along `normal` with `up` on screen (canvas y down). */
function view(up: number[], right: number[]) {
  return (p: number[]) => [p[0] * right[0] + p[1] * right[1] + p[2] * right[2], -(p[0] * up[0] + p[1] * up[1] + p[2] * up[2])]
}

describe('in-panel reformat (RadiAnt Ctrl+Alt+1/2/3)', () => {
  it('coronal: S top, I bottom, R left, L right (as RadiAnt)', () => {
    expect(orientationLetters([0, 0, 0], view([0, 0, 1], [1, 0, 0]))).toEqual({ top: 'S', bottom: 'I', left: 'R', right: 'L' })
  })

  it('sagittal: S top, A left, P right (as RadiAnt)', () => {
    expect(orientationLetters([0, 0, 0], view([0, 0, 1], [0, 1, 0]))).toEqual({ top: 'S', bottom: 'I', left: 'A', right: 'P' })
  })

  it('a turned view gets combined letters (RadiAnt: sagittal rolled 45° → AS, IA, SP)', () => {
    const c = Math.SQRT1_2
    const l = orientationLetters([0, 0, 0], view([0, -c, c], [0, c, c]))
    expect(l.top).toBe('AS')
    expect(l.right).toBe('PS')
    expect(orientationLetters([0, 0, 0], view([0, 0, 1], [0, Math.cos(0.22), Math.sin(0.22)])).right).toBe('P')
  })

  it('axial: A top, R left', () => {
    expect(orientationLetters([0, 0, 0], view([0, -1, 0], [1, 0, 0]))).toEqual({ top: 'A', bottom: 'P', left: 'R', right: 'L' })
  })

  it('slice spacing along the view normal (P04: 0.457 mm pixels → "T: 0.5mm")', () => {
    const dir = [1, 0, 0, 0, 1, 0, 0, 0, 1]
    const spacing = [0.457, 0.457, 2]
    expect(sliceSpacingAlong(dir, spacing, [0, 1, 0])).toBe(0.457)
    expect(sliceSpacingAlong(dir, spacing, [-1, 0, 0])).toBe(0.457)
    expect(sliceSpacingAlong(dir, spacing, [0, 0, 1])).toBe(2)
    expect(sliceSpacingAlong([], spacing, [0, 0, 1])).toBeNull()
  })

  it('needs several single-frame images with positions (a Topogram cannot be reformatted)', () => {
    expect(canReformat([{ imagePositionPatient: [0, 0, 0] }])).toBe(false)
    expect(canReformat([{ imagePositionPatient: [0, 0, 0] }, { imagePositionPatient: [0, 0, 2] }])).toBe(true)
    expect(canReformat([{ numberOfFrames: 40, imagePositionPatient: [0, 0, 0] }])).toBe(false)
  })

  it('reformats along the volume axes (P04 is tilted 1.6°: RadiAnt keeps one slice per row)', () => {
    const r = [0.9994, 0.0283, 0.0202]
    const c = [-0.0283, 0.9996, 0]
    const k = [0, 0, 1]
    const o = volumeAlignedOrientation([...r, ...c, ...k], 'coronal')!
    expect(o.viewPlaneNormal).toEqual(c.map((v) => -v))
    expect(o.viewUp).toEqual(k)
    const sag = volumeAlignedOrientation([...r, ...c, ...k], 'sagittal')!
    expect(sag.viewPlaneNormal).toEqual(r)
    expect(sag.viewUp).toEqual(k)
    // Slices stored feet-first (k = −z): up still points to the head.
    expect(volumeAlignedOrientation([1, 0, 0, 0, 1, 0, 0, 0, -1], 'coronal')!.viewUp).toEqual([-0, -0, 1])
  })
})

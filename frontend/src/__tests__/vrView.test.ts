import { describe, expect, it } from 'vitest'
import { VR_VIEWS, anglesText, eyeDirection, rewindowPoints, uprightUp, vrAngles } from '../vrView'

describe('3D VR window overlay (RadiAnt)', () => {
  it('front view: L-R 0.0° S-I 0.0° Roll 0.0°', () => {
    expect(anglesText(vrAngles([0, -1, 0], [0, 0, 1]))).toBe('L-R: 0.0° S-I: 0.0° Roll: 0.0°')
  })

  it('3D rotate ▾ views as RadiAnt: Left → L-R 90.0°, Superior → S-I 90.0°', () => {
    const v = (label: string) => VR_VIEWS.find((x) => x.label === label)!
    expect(anglesText(vrAngles(v('Left').eye, v('Left').up))).toBe('L-R: 90.0° S-I: 0.0° Roll: 0.0°')
    expect(anglesText(vrAngles(v('Superior').eye, v('Superior').up))).toBe('L-R: 0.0° S-I: 90.0° Roll: 0.0°')
    expect(VR_VIEWS.map((x) => x.key)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('yaw / pitch round-trip (RadiAnt after two drags: L-R −31.8°, S-I 31.8°)', () => {
    const lr = (-31.8 * Math.PI) / 180
    const si = (31.8 * Math.PI) / 180
    expect(anglesText(vrAngles(eyeDirection(lr, si), uprightUp(lr, si)))).toBe('L-R: -31.8° S-I: 31.8° Roll: 0.0°')
  })

  it('roll is the turn round the eye direction', () => {
    const a = vrAngles([0, -1, 0], [Math.sin(0.5), 0, Math.cos(0.5)])
    expect(Math.abs(a.roll)).toBeCloseTo((0.5 * 180) / Math.PI, 3)
  })

  it('a preset curve moved to a new window keeps its shape', () => {
    const pts = [[187, 0], [287, 0.5], [387, 1]]
    expect(rewindowPoints(pts, { wl: 287, ww: 200 }, { wl: 300, ww: 400 })).toEqual([[100, 0], [300, 0.5], [500, 1]])
  })
})

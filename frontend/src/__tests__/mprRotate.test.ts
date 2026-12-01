import { describe, expect, it } from 'vitest'
import { RADIANS_PER_PIXEL, dragRotation, normalAlong, rotateCamera, rotateVector, screenAxes, type Cam, type V3 } from '../mprRotate'

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))

// Cornerstone's sagittal view: looking along +x, head up.
const sag: Cam = { position: [-500, 0, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], viewPlaneNormal: [1, 0, 0] }

describe('3D MPR rotate (RadiAnt)', () => {
  it('Rodrigues rotation', () => {
    close(rotateVector([1, 0, 0], [0, 0, 1], Math.PI / 2), [0, 1, 0])
    close(rotateVector([0, 0, 1], [0, 0, 1], 1), [0, 0, 1])
  })

  it('rate as RadiAnt: 80 px → 12.7°, 160 px → 25.5° (one radian per 360 px)', () => {
    expect((80 * RADIANS_PER_PIXEL * 180) / Math.PI).toBeCloseTo(12.7, 0)
    expect((160 * RADIANS_PER_PIXEL * 180) / Math.PI).toBeCloseTo(25.5, 0)
  })

  it('a sideways drag in the sagittal pane turns round head–foot (the axial normal); the axial keeps its view', () => {
    const r = dragRotation(sag, 80, 0)!
    expect(Math.abs(r.axis[2])).toBeCloseTo(1, 6)
    expect(normalAlong([0, 0, 1], r.axis)).toBe(true)
    expect(normalAlong([0, 1, 0], r.axis)).toBe(false)
    const turned = rotateCamera(sag, [0, 0, 0], r.axis, r.angle)
    expect(turned.viewUp).toEqual(sag.viewUp)
    expect(Math.abs(turned.viewPlaneNormal[1])).toBeGreaterThan(0.2)
  })

  it('an up / down drag turns round the screen-right axis (sign as RadiAnt)', () => {
    const { right } = screenAxes(sag)
    const r = dragRotation(sag, 0, 50)!
    close(r.axis, right.map((v) => -v) as V3)
    expect(dragRotation(sag, 0, 0)).toBeNull()
  })

  it('turns about the crosshair centre, not the origin', () => {
    const cam: Cam = { ...sag, focalPoint: [10, 0, 0], position: [-490, 0, 0] }
    const t = rotateCamera(cam, [10, 0, 0], [0, 0, 1], Math.PI / 2)
    close(t.focalPoint, [10, 0, 0])
  })
})

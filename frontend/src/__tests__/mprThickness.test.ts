import { describe, expect, it } from 'vitest'
import { MPR_THICKNESS, dragThickness, mmPerPixel, nextThickMode, setThickMode, thicknessLabel, type Thickness } from '../mprThickness'

describe('3D MPR thickness (RadiAnt)', () => {
  it('F2: MPR → MIP 10.0mm → MinIP 10.0mm → Avg 10.0mm → MPR', () => {
    const labels: string[] = []
    let t: Thickness = MPR_THICKNESS
    for (let i = 0; i < 5; i++) { labels.push(thicknessLabel(t)); t = nextThickMode(t) }
    expect(labels).toEqual(['MPR', 'MIP 10.0mm', 'MinIP 10.0mm', 'Avg 10.0mm', 'MPR'])
  })

  it('drag at a tenth of the pixel per screen pixel (P04 0.457 mm: +60 px 10.0 → 12.7, −200 px → 3.6)', () => {
    const per = mmPerPixel(0.457)
    const mip = setThickMode(MPR_THICKNESS, 'minip')
    const up = dragThickness(mip, -60, per)
    expect(thicknessLabel(up)).toBe('MinIP 12.7mm')
    expect(thicknessLabel(dragThickness(up, 200, per))).toBe('MinIP 3.6mm')
  })

  it('down to nothing → MPR; up again → the last projection from zero (RadiAnt: MinIP 4.6mm after 100 px)', () => {
    const per = mmPerPixel(0.457)
    const thin = dragThickness(setThickMode(MPR_THICKNESS, 'minip'), 1000, per)
    expect(thicknessLabel(thin)).toBe('MPR')
    expect(thicknessLabel(dragThickness(thin, -100, per))).toBe('MinIP 4.6mm')
  })

  it('choosing a mode in the menu keeps the slab', () => {
    const t = dragThickness(setThickMode(MPR_THICKNESS, 'mip'), -60, mmPerPixel(0.457))
    expect(thicknessLabel(setThickMode(t, 'avg'))).toBe('Avg 12.7mm')
    expect(thicknessLabel(setThickMode(t, 'mpr'))).toBe('MPR')
  })
})

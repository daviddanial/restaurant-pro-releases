import { describe, expect, it } from 'vitest'
import { MAX_MPR_WINDOWS, clampRect, initialRect, mprWindowTitle } from '../mprWindow'

const screen = { x: 0, y: 0, w: 1850, h: 1016 }

describe('3D MPR window (RadiAnt)', () => {
  it('opens 800 × 600 centred over the viewer (RadiAnt: 605,311 over 70,101 1850×1016)', () => {
    expect(initialRect(screen)).toEqual({ x: 525, y: 208, w: 800, h: 600 })
    expect(initialRect(screen, 1)).toEqual({ x: 549, y: 232, w: 800, h: 600 })
  })

  it('fits a small screen', () => {
    const r = initialRect({ x: 0, y: 0, w: 700, h: 500 })
    expect(r.w).toBeLessThanOrEqual(700)
    expect(r.h).toBeLessThanOrEqual(500)
  })

  it('keeps the title bar reachable and a minimum size', () => {
    expect(clampRect({ x: -2000, y: -50, w: 100, h: 100 }, screen)).toEqual({ x: -280, y: 0, w: 360, h: 260 })
    expect(clampRect({ x: 5000, y: 5000, w: 800, h: 600 }, screen)).toEqual({ x: 1770, y: 984, w: 800, h: 600 })
  })

  it('title as RadiAnt: "3D MPR - <patient> - <date time> - <series>"', () => {
    expect(mprWindowTitle('ANON^P04', '3/15/2026 11:18:32 AM', 'Liver_Delay 2.00 Br40 S5 ax'))
      .toBe('3D MPR - ANON P04 - 3/15/2026 11:18:32 AM - Liver_Delay 2.00 Br40 S5 ax')
    expect(mprWindowTitle('***', '', 'Liver_Delay')).toBe('3D MPR - *** - Liver_Delay')
    expect(MAX_MPR_WINDOWS).toBe(3)
  })
})

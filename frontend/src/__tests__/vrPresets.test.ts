import { describe, expect, it } from 'vitest'
import { RADIANT_3D_PRESETS, find3DPreset, presetOverlay, toViewportPreset } from '../vrPresets'

describe('RadiAnt 3D presets (RadiAnt 2026.1, P04)', () => {
  it('lists the nine presets in RadiAnt order with its window values', () => {
    expect(RADIANT_3D_PRESETS.map((p) => [p.name, p.kind, p.wl, p.ww])).toEqual([
      ['Angio', 'VR', 287, 332],
      ['Airways', 'VR', -538, 409],
      ['Bones and skin 1', 'VR', 79, 1642],
      ['Bones and skin 2', 'VR', -50, 1220],
      ['Bones and skin 3', 'VR', 275, 2350],
      ['Bones B/W', 'VR', 800, 1200],
      ['Skin B/W', 'VR', -50, 1500],
      ['MIP B/W', 'MIP', 350, 700],
      ['MIP B/W Inverse', 'MIP', 350, 700],
    ])
    expect(find3DPreset('MIP B/W Inverse').inverse).toBe(true)
    expect(find3DPreset('nope').name).toBe('Angio')
  })

  it('overlay text like RadiAnt', () => {
    expect(presetOverlay(find3DPreset('Airways'))).toEqual({ label: 'VR', window: 'WL: -538 WW: 409' })
    expect(presetOverlay(find3DPreset('MIP B/W'))).toEqual({ label: 'MIP', window: 'WL: 350 WW: 700' })
  })

  it('builds valid vtk preset strings (count + points), transparent below the window', () => {
    for (const p of RADIANT_3D_PRESETS.filter((x) => x.kind === 'VR')) {
      const v = toViewportPreset(p)
      const op = v.scalarOpacity.split(' ').map(Number)
      expect(op[0]).toBe(op.length - 1)
      expect(op.length % 2).toBe(1)
      const col = v.colorTransfer.split(' ').map(Number)
      expect(col[0]).toBe(col.length - 1)
      expect((col.length - 1) % 4).toBe(0)
      // Opacity 0 at the window's lower end; HU points ascending.
      const pts = op.slice(1)
      const lowEdge = p.wl - p.ww / 2
      const atLow = pts.findIndex((_, i) => i % 2 === 0 && pts[i] === lowEdge)
      expect(atLow).toBeGreaterThanOrEqual(0)
      expect(pts[atLow + 1]).toBe(0)
      const hus = pts.filter((_, i) => i % 2 === 0)
      expect([...hus].sort((a, b) => a - b)).toEqual(hus)
    }
  })
})

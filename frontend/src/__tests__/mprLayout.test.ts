import { describe, expect, it } from 'vitest'
import { DEFAULT_MPR_LAYOUT, MPR_LAYOUTS, PANE_COLORS, mprGrid, mprWindowText, nextMprLayout } from '../mprLayout'

describe('3D MPR window panes (RadiAnt)', () => {
  it('layout menu in RadiAnt order, default 2 Columns [2|1]; Telerad 3D layout last', () => {
    expect(MPR_LAYOUTS.map((l) => l.label)).toEqual([
      '2 Columns [2|1]', '2 Columns [1|2]', '3 Columns', '2 Rows [2|1]', '2 Rows [1|2]', '3 Rows', '2 × 2 with 3D',
    ])
    expect(DEFAULT_MPR_LAYOUT).toBe('cols21')
  })

  it('places the planes as RadiAnt (sagittal over axial | coronal …)', () => {
    expect(mprGrid('cols21', null)).toEqual({ areas: '"sag cor" "ax cor"', columns: 2, rows: 2, shown: ['axial', 'sagittal', 'coronal'] })
    expect(mprGrid('cols3', null).areas).toBe('"sag cor ax"')
    expect(mprGrid('rows21', null).areas).toBe('"sag cor" "ax ax"')
    expect(mprGrid('rows3', null)).toMatchObject({ columns: 1, rows: 3 })
    expect(mprGrid('quad3d', null).shown).toEqual(['axial', 'sagittal', 'coronal', 'fourth'])
  })

  it('maximised pane fills the window (double-click / Enter)', () => {
    expect(mprGrid('cols21', 'axial')).toEqual({ areas: '"ax"', columns: 1, rows: 1, shown: ['axial'] })
  })

  it('F4 runs through the six RadiAnt layouts and back', () => {
    const seen = ['cols21']
    let l = nextMprLayout('cols21')
    while (l !== 'cols21') { seen.push(l); l = nextMprLayout(l) }
    expect(seen).toEqual(['cols21', 'cols12', 'cols3', 'rows21', 'rows12', 'rows3'])
    expect(nextMprLayout('quad3d')).toBe('cols21')
  })

  it('RadiAnt colours and overlay text', () => {
    expect(PANE_COLORS).toMatchObject({ axial: '#ffe30d', sagittal: '#33bbff', coronal: '#ff3d89' })
    expect(mprWindowText({ center: 90, width: 190 }, { center: 90, width: 190 })).toBe('WL: 90 WW: 190 [D]')
    expect(mprWindowText({ center: 120, width: 400 }, { center: 90, width: 190 })).toBe('WL: 120 WW: 400')
    expect(mprWindowText(null, null)).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { filterRows, rowKey, selectRow, slotsForSeries, type OpenSeriesRow } from '../openMultipleSeries'

const row = (seriesIdx: number, description: string, time: string, studyId?: string): OpenSeriesRow => ({
  ...(studyId ? { studyId } : {}), seriesIdx, number: String(seriesIdx + 1), time, modality: 'CT', description, patient: 'ANON P04',
})

// P04 as RadiAnt lists it.
const rows = [
  row(0, 'Topogram 0.60 Tr20 cor', '3/15/2026 11:09:52 AM'),
  row(1, 'Liver_NC 2.00 Br40 S5 ax', '3/15/2026 11:18:56 AM'),
  row(2, 'Liver_Art 2.00 Br40 S5 ax', '3/15/2026 11:19:52 AM'),
  row(3, 'Liver_Art Br40 S5 sag Radial', '3/15/2026 11:21:48 AM'),
  row(4, 'Liver_Vein 2.00 Br40 S5 ax', '3/15/2026 11:21:12 AM'),
  row(5, 'Liver_Delay 2.00 Br40 S5 ax', '3/15/2026 11:22:20 AM'),
]

describe('Open multiple series (RadiAnt F4)', () => {
  it('Find text: any column, any case (RadiAnt: "ART" → both Art series; "11:21" → sag Radial and Vein)', () => {
    expect(filterRows(rows, 'ART').map((r) => r.seriesIdx)).toEqual([2, 3])
    expect(filterRows(rows, '11:21').map((r) => r.seriesIdx)).toEqual([3, 4])
    expect(filterRows(rows, '  ')).toHaveLength(6)
  })

  it('click selects one, Ctrl toggles, Shift selects a range', () => {
    const keys = rows.map(rowKey)
    let s = selectRow({ keys: new Set(), anchor: null }, keys, keys[4], { ctrl: false, shift: false })
    s = selectRow(s, keys, keys[1], { ctrl: true, shift: false })
    s = selectRow(s, keys, keys[2], { ctrl: true, shift: false })
    expect([...s.keys].sort()).toEqual([keys[1], keys[2], keys[4]].sort())
    s = selectRow(s, keys, keys[2], { ctrl: true, shift: false })
    expect(s.keys.has(keys[2])).toBe(false)
    const r = selectRow(selectRow({ keys: new Set(), anchor: null }, keys, keys[1], { ctrl: false, shift: false }), keys, keys[3], { ctrl: false, shift: true })
    expect([...r.keys]).toEqual([keys[1], keys[2], keys[3]])
    expect(selectRow(r, keys, keys[0], { ctrl: false, shift: false }).keys).toEqual(new Set([keys[0]]))
  })

  it('opens one panel per series in list order, smallest grid, last panel active, kept image', () => {
    const r = slotsForSeries([{ seriesIdx: 1 }, { seriesIdx: 2 }, { seriesIdx: 4 }], [{ id: 'slot-0', seriesIdx: 2, instanceIdx: 50 }])!
    expect(r.layout).toBe('1x3')
    expect(r.slots.map((s) => [s.seriesIdx, s.instanceIdx])).toEqual([[1, 0], [2, 50], [4, 0]])
    expect(r.activeId).toBe(r.slots[2].id)
    expect(slotsForSeries([0, 1, 2, 3].map((seriesIdx) => ({ seriesIdx })), [])!.layout).toBe('2x2')
    expect(slotsForSeries([0, 1, 2, 3, 4].map((seriesIdx) => ({ seriesIdx })), [])!.layout).toBe('3+2')
    expect(slotsForSeries([0, 1, 2, 3, 4, 5].map((seriesIdx) => ({ seriesIdx })), [])!.layout).toBe('3x2')
    expect(slotsForSeries([{ seriesIdx: 5 }], [])!.layout).toBe('1x1')
    expect(slotsForSeries([], [])).toBeNull()
  })

  it('takes series of a prior; 7 series → 4 + 3 (RadiAnt has no six-panel cap); stops at 25', () => {
    const r = slotsForSeries([{ seriesIdx: 1, studyId: 'P' }, ...[0, 1, 2, 3, 4, 5].map((seriesIdx) => ({ seriesIdx }))], [])!
    expect(r.slots).toHaveLength(7)
    expect(r.layout).toBe('r4-3')
    expect(r.slots[0]).toEqual({ id: 'slot-0', studyId: 'P', seriesIdx: 1, instanceIdx: 0 })
    const many = slotsForSeries(Array.from({ length: 30 }, (_, seriesIdx) => ({ seriesIdx })), [])!
    expect(many.slots).toHaveLength(25)
    expect(many.layout).toBe('r7-7-7-4')
  })
})

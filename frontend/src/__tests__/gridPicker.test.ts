import { describe, expect, it } from 'vitest'
import { gridLayout, gridOf, layoutClassName, layoutForCount, layoutGridStyle, panelSpan, pickGrid, rowCountsFor, rowsOf, slotCount, type ViewportSlot } from '../viewportLayout'

const s = (id: string, seriesIdx: number): ViewportSlot => ({ id, seriesIdx, instanceIdx: 0 })

describe('Split screen picker (RadiAnt, card 7.1)', () => {
  it('any grid up to 5 × 5; the named layouts keep their names', () => {
    expect(gridLayout(1, 1)).toBe('1x1')
    expect(gridLayout(2, 1)).toBe('1x2')
    expect(gridLayout(3, 1)).toBe('1x3')
    expect(gridLayout(2, 2)).toBe('2x2')
    expect(gridLayout(3, 2)).toBe('3x2')
    expect(gridLayout(5, 5)).toBe('g5x5')
    expect(gridLayout(9, 9)).toBe('g5x5')
    expect(slotCount('g4x3')).toBe(12)
    expect(gridOf('g2x3')).toEqual({ cols: 2, rows: 3 })
    expect(layoutClassName('g5x5')).toBe('layout-grid')
    expect(layoutGridStyle('g4x3')).toEqual({ '--grid-cols': '4', '--grid-rows': '3' })
    expect(layoutGridStyle('2x2')).toBeUndefined()
  })

  it('1 × 1 with a series picked as 3 × 2: the series stays top-left, five empty panels, the last is active', () => {
    const r = pickGrid(3, 2, [{ ...s('slot-0', 5), instanceIdx: 38 }])
    expect(r.layout).toBe('3x2')
    expect(r.slots[0]).toEqual({ id: 'slot-0', seriesIdx: 5, instanceIdx: 38 })
    expect(r.slots.slice(1).every((x) => x.empty)).toBe(true)
    expect(new Set(r.slots.map((x) => x.id)).size).toBe(6)
    expect(r.activeId).toBe(r.slots[5].id)
  })

  it('reading order is kept (3 × 1 NC, Art, Delay → 2 × 3); fewer panels drop the last ones (2 × 2 → 2 × 1 keeps the top two)', () => {
    const three = [s('a', 1), s('b', 2), s('c', 5)]
    const r = pickGrid(2, 3, three)
    expect(r.layout).toBe('g2x3')
    expect(r.slots.slice(0, 3).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(r.slots.slice(3).every((x) => x.empty)).toBe(true)
    const four = [s('a', 1), s('b', 2), s('c', 3), s('d', 0)]
    const r2 = pickGrid(2, 1, four)
    expect(r2.slots.map((x) => x.id)).toEqual(['a', 'b'])
    expect(r2.activeId).toBe('b')
  })

  it('RadiAnt layout for n panels (F4, Ctrl+click, Split series; checked for 2–17, 20, 21, 25)', () => {
    const seen: Record<number, string> = {
      2: '2', 3: '3', 4: '2-2', 5: '3-2', 6: '3-3', 7: '4-3', 8: '4-4', 9: '5-4', 10: '4-4-2', 11: '4-4-3', 12: '4-4-4',
      13: '5-5-3', 14: '5-5-4', 15: '5-5-5', 16: '6-6-4', 17: '6-6-5', 20: '7-7-6', 21: '6-6-6-3', 25: '7-7-7-4',
    }
    for (const [n, rows] of Object.entries(seen)) expect(rowCountsFor(Number(n)).join('-')).toBe(rows)
    expect(layoutForCount(6)).toBe('3x2')
    expect(layoutForCount(7)).toBe('r4-3')
    expect(layoutForCount(8)).toBe('g4x2')
    expect(layoutForCount(10)).toBe('r4-4-2')
    expect(layoutForCount(25)).toBe('r7-7-7-4')
    expect(slotCount('r7-7-7-4')).toBe(25)
  })

  it('a shorter row has wider panels: 4 + 4 + 2 → the last two span twice as much', () => {
    expect(rowsOf('r4-4-2')).toEqual([4, 4, 2])
    expect(layoutGridStyle('r4-4-2')).toEqual({ '--grid-cols': '4', '--grid-rows': '3' })
    expect([0, 3, 4, 8, 9].map((i) => panelSpan('r4-4-2', i))).toEqual([1, 1, 1, 2, 2])
    expect(layoutGridStyle('r7-7-7-4')).toEqual({ '--grid-cols': '28', '--grid-rows': '4' })
    expect(panelSpan('r7-7-7-4', 0)).toBe(4)
    expect(panelSpan('r7-7-7-4', 24)).toBe(7)
    expect(rowsOf('3+2')).toEqual([3, 2])
    expect(rowsOf('g3x2')).toEqual([3, 3])
  })
})

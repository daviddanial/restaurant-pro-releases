import { describe, expect, it } from 'vitest'
import { gridLayout, gridOf, layoutClassName, layoutForCount, layoutGridStyle, pickGrid, slotCount, type ViewportSlot } from '../viewportLayout'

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

  it('more than 6 panels opened at once get the smallest grid that holds them', () => {
    expect(layoutForCount(6)).toBe('3x2')
    expect(layoutForCount(7)).toBe('g3x3')
    expect(layoutForCount(10)).toBe('g4x3')
    expect(layoutForCount(25)).toBe('g5x5')
  })
})

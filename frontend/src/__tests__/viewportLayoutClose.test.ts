import { describe, expect, it } from 'vitest'
import { MAX_PANELS, addSlot, buildSlots, closeSlot, layoutForCount, panelHeaderText, slotCount } from '../viewportLayout'

const slots = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, seriesIdx: i, instanceIdx: 0 }))

describe('closing panels (RadiAnt: 2×2 → 3 side by side → 2 → 1)', () => {
  it('layout for the panels left', () => {
    expect([6, 5, 4, 3, 2, 1, 0].map(layoutForCount)).toEqual(['3x2', '3+2', '2x2', '1x3', '1x2', '1x1', '1x1'])
    expect([slotCount('1x3'), slotCount('3+2'), slotCount('3x2')]).toEqual([3, 5, 6])
  })
  it('keeps the others in order; the active panel stays active', () => {
    const r = closeSlot(slots, 'b', 'd')
    expect(r.slots.map((s) => s.id)).toEqual(['a', 'c', 'd'])
    expect(r.activeId).toBe('d')
  })
  it('closing the active panel activates the one now in its place, or the last', () => {
    expect(closeSlot(slots, 'b', 'b').activeId).toBe('c')
    expect(closeSlot(slots, 'd', 'd').activeId).toBe('c')
  })
  it('unknown id changes nothing', () => {
    expect(closeSlot(slots, 'x', 'a').slots).toBe(slots)
  })
})

describe('panel header text', () => {
  it('formats like RadiAnt', () => {
    expect(panelHeaderText('ANON^P04', '3/15/2026 11:10:47 AM', 'Liver_NC 2.00 Br40 S5 ax'))
      .toBe('ANON P04 - 3/15/2026 11:10:47 AM - Liver_NC 2.00 Br40 S5 ax')
    expect(panelHeaderText('DOE^JOHN^^^', null, 'AX')).toBe('DOE JOHN - AX')
  })
})

describe('re-growing after a close', () => {
  it('new panels get ids not already used', () => {
    const kept = [{ id: 'slot-0', seriesIdx: 0, instanceIdx: 0 }, { id: 'slot-3', seriesIdx: 3, instanceIdx: 0 }]
    const ids = buildSlots('2x2', 6, kept).map((s) => s.id)
    expect(new Set(ids).size).toBe(4)
    expect(ids.slice(0, 2)).toEqual(['slot-0', 'slot-3'])
  })
})

describe('Ctrl+click opens the series in a new panel (RadiAnt: 1×1 → 1×2 → 3 → 2×2 → 3 + 2)', () => {
  it('adds a panel at the end with a fresh id and makes it active', () => {
    let cur = [{ id: 'slot-0', seriesIdx: 1, instanceIdx: 0 }]
    const layouts: string[] = []
    for (let i = 2; i <= 5; i++) {
      const r = addSlot(cur, i)!
      expect(r.activeId).toBe(r.slots[r.slots.length - 1].id)
      expect(r.slots[r.slots.length - 1].seriesIdx).toBe(i)
      cur = r.slots
      layouts.push(layoutForCount(cur.length))
    }
    expect(layouts).toEqual(['1x2', '1x3', '2x2', '3+2'])
    expect(new Set(cur.map((s) => s.id)).size).toBe(5)
  })
  it('stops at the most panels Telerad opens', () => {
    const full = Array.from({ length: MAX_PANELS }, (_, i) => ({ id: `slot-${i}`, seriesIdx: i, instanceIdx: 0 }))
    expect(addSlot(full, 0)).toBeNull()
  })
})

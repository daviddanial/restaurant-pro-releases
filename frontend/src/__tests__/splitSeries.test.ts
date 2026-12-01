import { describe, expect, it } from 'vitest'
import { lowestImage, splitParts, type SplitInstance } from '../splitSeries'
import { splitSlot, type ViewportSlot } from '../viewportLayout'

// The synthetic study of capture 07g (same positions and orientations).
const AX = [1, 0, 0, 0, 1, 0]
const COR = [1, 0, 0, 0, 0, -1]
const ax = (z: number): SplitInstance => ({ imagePositionPatient: [0, 0, z], imageOrientationPatient: AX })
const cor = (y: number): SplitInstance => ({ imagePositionPatient: [0, y, 0], imageOrientationPatient: COR })

const twoStacks = Array.from({ length: 120 }, (_, i) => ax(-2.5 * (i < 70 ? i : i - 70)))
const twoOrient = Array.from({ length: 80 }, (_, i) => (i < 50 ? ax(-2.5 * i) : cor(-60 + 2.5 * (i - 50))))
const twoPhases = Array.from({ length: 100 }, (_, i) => ax(-2.5 * (i < 60 ? i : i - 60)))
const normal = Array.from({ length: 60 }, (_, i) => ax(-2.5 * i))
const dwi = [0, 1, 2].flatMap(() => Array.from({ length: 20 }, (_, j) => ax(-2.5 * j)))

describe('Split series (RadiAnt Ctrl+F5)', () => {
  it('one part per repeat of a slice position (RadiAnt: 70 + 50, 60 + 40, 3 × 20)', () => {
    expect(splitParts(twoStacks).map((p) => p.length)).toEqual([70, 50])
    expect(splitParts(twoStacks)[1][0]).toBe(70)
    expect(splitParts(twoPhases).map((p) => p.length)).toEqual([60, 40])
    const d = splitParts(dwi)
    expect(d.map((p) => [p[0], p.length])).toEqual([[0, 20], [20, 20], [40, 20]])
  })

  it('one part per orientation (RadiAnt: 50 axial + 30 coronal)', () => {
    const p = splitParts(twoOrient)
    expect(p.map((x) => [x[0], x.length])).toEqual([[0, 50], [50, 30]])
  })

  it('a normal series stays one part', () => {
    expect(splitParts(normal)).toEqual([normal.map((_, i) => i)])
    expect(splitParts([{}, {}])).toEqual([[0, 1]])
  })

  it('each part opens at its image lowest along the normal (RadiAnt: 70/70, 50/50, 20/20, coronal 1/30, NORMAL 60/60)', () => {
    const [a, b] = splitParts(twoStacks)
    expect(lowestImage(twoStacks, a)).toBe(69)
    expect(lowestImage(twoStacks, b)).toBe(49)
    const [axial, coronal] = splitParts(twoOrient)
    expect(lowestImage(twoOrient, axial)).toBe(49)
    expect(lowestImage(twoOrient, coronal)).toBe(0)
    expect(splitParts(dwi).map((p) => lowestImage(dwi, p))).toEqual([19, 19, 19])
    expect(lowestImage(normal, splitParts(normal)[0])).toBe(59)
    expect(lowestImage([{}, {}], [0, 1])).toBeNull()
  })
})

describe('Split series placement (RadiAnt)', () => {
  const parts = [[0, 1], [2, 3], [4, 5]]
  it('NORMAL | DWI (active) → NORMAL, b0 / b500, b1000; last part active', () => {
    const slots: ViewportSlot[] = [{ id: 'slot-0', seriesIdx: 3, instanceIdx: 0 }, { id: 'slot-1', seriesIdx: 4, instanceIdx: 7 }]
    const r = splitSlot(slots, 'slot-1', parts, () => 1)!
    expect(r.slots.map((s) => [s.id, s.seriesIdx, s.part?.[0] ?? null, s.instanceIdx])).toEqual([
      ['slot-0', 3, null, 0], ['slot-1', 4, 0, 1], ['slot-2', 4, 2, 1], ['slot-3', 4, 4, 1],
    ])
    expect(r.activeId).toBe('slot-3')
  })

  it('DWI (active) | NORMAL → b0, NORMAL / b500, b1000', () => {
    const slots: ViewportSlot[] = [{ id: 'slot-0', seriesIdx: 4, instanceIdx: 0 }, { id: 'slot-1', seriesIdx: 3, instanceIdx: 59 }]
    const r = splitSlot(slots, 'slot-0', parts, () => 1)!
    expect(r.slots.map((s) => [s.seriesIdx, s.part?.[0] ?? null])).toEqual([[4, 0], [3, null], [4, 2], [4, 4]])
  })

  it('one part: the panel keeps what it shows (whole series, or a part) and moves to the lowest image', () => {
    expect(splitSlot([{ id: 'slot-0', seriesIdx: 3, instanceIdx: 0 }], 'slot-0', [[0, 1, 2]], () => 2)!.slots)
      .toEqual([{ id: 'slot-0', seriesIdx: 3, instanceIdx: 2 }])
    expect(splitSlot([{ id: 'slot-0', seriesIdx: 3, instanceIdx: 0, part: [5, 6] }], 'slot-0', [[5, 6]], () => 1)!.slots)
      .toEqual([{ id: 'slot-0', seriesIdx: 3, instanceIdx: 1, part: [5, 6] }])
  })

  it('12 parts open as 12 panels (RadiAnt 12 PHASES → 4 + 4 + 4); stops at 25', () => {
    const twelve = Array.from({ length: 12 }, (_, k) => [k])
    const r = splitSlot([{ id: 'slot-0', seriesIdx: 13, instanceIdx: 0 }], 'slot-0', twelve, () => 0)!
    expect(r.slots).toHaveLength(12)
    const full: ViewportSlot[] = Array.from({ length: 24 }, (_, i) => ({ id: `slot-${i}`, seriesIdx: i, instanceIdx: 0 }))
    expect(splitSlot(full, 'slot-0', parts, () => 0)!.slots).toHaveLength(25)
  })
})

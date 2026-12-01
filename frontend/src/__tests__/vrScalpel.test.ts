import { describe, expect, it } from 'vitest'
import {
  EMPTY_HISTORY, activeCuts, canRedo, canUndo, clearHistory, cutSlice, polygonMask, pushStep, redo, undo, type Cut,
} from '../vrScalpel'

const square = polygonMask([[2, 2], [6, 2], [6, 6], [2, 6]], 8, 8)
const cut = (mode: Cut['mode']): Cut => ({ mode, mask: square, w: 8, h: 8, proj: { o: [0, 0], di: [1, 0], dj: [0, 1], dk: [0, 0] } })

describe('3D VR Scalpel (RadiAnt)', () => {
  it('the drawn area becomes a mask over the view', () => {
    expect(square.reduce((s, v) => s + v, 0)).toBe(16)
    expect(square[3 * 8 + 3]).toBe(1)
    expect(square[1 * 8 + 1]).toBe(0)
  })

  it('Cut inside removes the area through the whole depth; Cut outside keeps only the area', () => {
    for (const k of [0, 5]) {
      const s = new Int16Array(64).fill(100)
      expect(cutSlice(s, 8, 8, k, cut('inside'), -1024)).toBe(true)
      expect(s[3 * 8 + 3]).toBe(-1024)
      expect(s[0]).toBe(100)
    }
    const s = new Int16Array(64).fill(100)
    cutSlice(s, 8, 8, 0, cut('outside'), -1024)
    expect(s[3 * 8 + 3]).toBe(100)
    expect(s[0]).toBe(-1024)
  })

  it('Ctrl+Z / Ctrl+Y; Reset is a step (Ctrl+Z after it brings the cut back)', () => {
    let h = pushStep(EMPTY_HISTORY, { kind: 'cut', cut: cut('inside') })
    expect(activeCuts(h)).toHaveLength(1)
    h = undo(h)
    expect(activeCuts(h)).toHaveLength(0)
    expect(canRedo(h)).toBe(true)
    h = redo(h)
    h = pushStep(h, { kind: 'restore' })
    expect(activeCuts(h)).toHaveLength(0)
    h = undo(h)
    expect(activeCuts(h)).toHaveLength(1)
  })

  it('a 3D snapshot brings its cuts back as one step', () => {
    const a = cut('inside')
    let h = pushStep(EMPTY_HISTORY, { kind: 'restore', cuts: [a] })
    expect(activeCuts(h)).toEqual([a])
    h = pushStep(h, { kind: 'cut', cut: cut('outside') })
    expect(activeCuts(h)).toHaveLength(2)
    expect(activeCuts(undo(undo(h)))).toHaveLength(0)
  })

  it('Clear history keeps the volume as it is, with nothing to undo', () => {
    const h = clearHistory(pushStep(EMPTY_HISTORY, { kind: 'cut', cut: cut('outside') }))
    expect(activeCuts(h)).toHaveLength(1)
    expect(canUndo(h)).toBe(false)
    expect(activeCuts(pushStep(h, { kind: 'restore' }))).toHaveLength(0)
  })
})

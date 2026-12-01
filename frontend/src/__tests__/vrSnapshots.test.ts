import { describe, expect, it } from 'vitest'
import {
  decodeMask, encodeMask, nextIndex, previousIndex, saveImageName, snapshotFileName, snapshotsFromJson, snapshotsToJson,
  type VrSnapshot,
} from '../vrSnapshots'
import { polygonMask } from '../vrScalpel'

const title = '3D VR - ANON P04 - 3/15/2026 11:18:31 AM - Liver_Delay 2.00 Br40 S5 ax'

describe('3D VR Save image and snapshots (RadiAnt)', () => {
  it('file names as RadiAnt', () => {
    expect(saveImageName(title, 0)).toBe('3D_VR_-_ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax_0000.jpg')
    expect(snapshotFileName(title)).toBe('ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax-3D-snapshot.json')
  })

  it('] and [ go round the list (RadiAnt: after taking 1, 2 → [ gives 1, then 2)', () => {
    expect(previousIndex(1, 2)).toBe(0)
    expect(previousIndex(0, 2)).toBe(1)
    expect([nextIndex(-1, 3), nextIndex(0, 3), nextIndex(1, 3), nextIndex(2, 3)]).toEqual([0, 1, 2, 0])
    expect(nextIndex(0, 0)).toBe(-1)
  })

  it('mask run lengths round-trip', () => {
    const m = polygonMask([[1, 1], [7, 1], [7, 5], [1, 5]], 9, 7)
    expect(decodeMask(encodeMask(m), m.length)).toEqual(m)
  })

  it('snapshot file round-trip; other files refused', () => {
    const mask = polygonMask([[1, 1], [4, 1], [4, 4], [1, 4]], 6, 6)
    const s: VrSnapshot = {
      camera: { position: [0, -500, 0], focalPoint: [0, 0, 0], viewUp: [0, 0, 1], parallelScale: 120 },
      presetName: 'Bones B/W', win: { wl: 800, ww: 1200 },
      cuts: [{ mode: 'inside', mask, w: 6, h: 6, proj: { o: [0, 0], di: [1, 0], dj: [0, 1], dk: [0, 0] } }],
    }
    const back = snapshotsFromJson(snapshotsToJson([s, s], '1.2.3'))
    expect(back.seriesUid).toBe('1.2.3')
    expect(back.snapshots).toHaveLength(2)
    expect(back.snapshots[0].presetName).toBe('Bones B/W')
    expect(back.snapshots[0].cuts[0].mask).toEqual(mask)
    expect(() => snapshotsFromJson('{"a":1}')).toThrow('Not a 3D snapshot file')
    expect(() => snapshotsFromJson('nonsense')).toThrow('Not a 3D snapshot file')
  })
})

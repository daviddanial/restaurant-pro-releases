import { describe, expect, it } from 'vitest'
import {
  addSlot,
  buildSlots,
  compareSlots,
  decodeSeriesDrag,
  dropStudySlots,
  encodeSeriesDrag,
  railStudyOrder,
  studySeriesSummary,
  type ViewportSlot,
} from '../viewportLayout'

describe('panels remember their study (RadiAnt: any series of any study in any panel)', () => {
  it('Ctrl+click on a prior series opens a new panel on that study', () => {
    const r = addSlot(buildSlots('1x1', 3), 1, 'PRIOR')!
    expect(r.slots).toEqual([
      { id: 'slot-0', seriesIdx: 0, instanceIdx: 0 },
      { id: 'slot-1', studyId: 'PRIOR', seriesIdx: 1, instanceIdx: 0 },
    ])
    expect(r.activeId).toBe('slot-1')
  })

  it('a layout change keeps a prior panel\'s series (not clamped to the current study\'s series count)', () => {
    const prev: ViewportSlot[] = [
      { id: 'slot-0', seriesIdx: 0, instanceIdx: 4 },
      { id: 'slot-1', studyId: 'PRIOR', seriesIdx: 5, instanceIdx: 7 },
    ]
    const built = buildSlots('2x2', 2, prev)
    expect(built[1]).toEqual({ id: 'slot-1', studyId: 'PRIOR', seriesIdx: 5, instanceIdx: 7 })
    expect(built.slice(2).every((s) => !s.studyId)).toBe(true)
  })

  it('Compare fills current | prior and keeps the first current panel', () => {
    const slots: ViewportSlot[] = [
      { id: 'slot-2', studyId: 'OLD', seriesIdx: 0, instanceIdx: 0 },
      { id: 'slot-0', seriesIdx: 1, instanceIdx: 30 },
    ]
    expect(compareSlots(slots, 3, 'PRIOR', 1, 25)).toEqual([
      { id: 'slot-0', seriesIdx: 1, instanceIdx: 30 },
      { id: 'slot-1', studyId: 'PRIOR', seriesIdx: 1, instanceIdx: 25 },
    ])
    const r = compareSlots([{ id: 'slot-1', seriesIdx: 0, instanceIdx: 0 }], 3, 'P', 0, 0)
    expect(r.map((s) => s.id)).toEqual(['slot-1', 'slot-0'])
  })

  it('Compare off closes the prior\'s panels; one panel always stays', () => {
    const slots: ViewportSlot[] = [
      { id: 'slot-0', seriesIdx: 1, instanceIdx: 0 },
      { id: 'slot-1', studyId: 'PRIOR', seriesIdx: 1, instanceIdx: 0 },
    ]
    expect(dropStudySlots(slots, 3)).toEqual([{ id: 'slot-0', seriesIdx: 1, instanceIdx: 0 }])
    expect(dropStudySlots([slots[1]], 3)).toEqual([{ id: 'slot-0', seriesIdx: 0, instanceIdx: 0 }])
  })

  it('rail drag carries the study and the series', () => {
    expect(decodeSeriesDrag(encodeSeriesDrag('abc-1', 2))).toEqual({ studyId: 'abc-1', seriesIdx: 2 })
    expect(decodeSeriesDrag(encodeSeriesDrag(undefined, 0))).toEqual({ seriesIdx: 0 })
    expect(decodeSeriesDrag('junk')).toBeNull()
  })
})

describe('series rail grouped by study (RadiAnt)', () => {
  it('lists the older study first', () => {
    const cur = { id: 'cur', study: { studyDate: '2026-08-10' } }
    const prior = { id: 'prior', study: { studyDate: '2026-06-11' } }
    const undated = { id: 'x', study: { studyDate: null } }
    expect(railStudyOrder([cur, undated, prior]).map((s) => s.id)).toEqual(['prior', 'cur', 'x'])
  })

  it('"CT: 3 series" per modality', () => {
    expect(studySeriesSummary([{ modality: 'CT' }, { modality: 'CT' }, { modality: 'CT' }])).toBe('CT: 3 series')
    expect(studySeriesSummary([{ modality: 'MR' }, { modality: 'SR' }, { modality: 'MR' }])).toBe('MR: 2 series, SR: 1 series')
  })
})

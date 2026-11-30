import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SYNC,
  autoSliceTarget,
  displayedMode,
  loadSyncSettings,
  manualSliceTarget,
  nextMode,
  nextUsableMode,
  saveSyncSettings,
  sliceLinked,
  syncModeLabel,
  windowLinked,
  zoomPanLinked,
  type SyncPane,
  type Vec3,
} from '../seriesSync'

const AXIAL: Vec3 = [0, 0, 1]
const CORONAL: Vec3 = [0, 1, 0]

/** Axial stack: `count` slices every `step` mm starting at z0 (z decreasing if step < 0). */
function axial(count: number, step: number, z0 = 0, extra: Partial<SyncPane> = {}): SyncPane {
  return {
    studyUid: 'S1',
    frameOfReferenceUid: null,
    modality: 'CT',
    normal: AXIAL,
    positions: Array.from({ length: count }, (_, i) => [0, 0, z0 + i * step] as Vec3),
    ...extra,
  }
}

function coronal(count: number): SyncPane {
  return {
    studyUid: 'S1',
    frameOfReferenceUid: null,
    modality: 'CT',
    normal: CORONAL,
    positions: Array.from({ length: count }, (_, i) => [0, i * 3, 0] as Vec3),
  }
}

describe('modes', () => {
  it('F5 cycles Auto → Disabled → Manual → Auto', () => {
    expect(nextMode('auto')).toBe('disabled')
    expect(nextMode('disabled')).toBe('manual')
    expect(nextMode('manual')).toBe('auto')
  })

  it('F5 skips modes that cannot link the panes (RadiAnt, P07 current | prior: Disabled ↔ Manual)', () => {
    const same = [axial(10, 2), axial(10, 2)]
    expect(nextUsableMode('auto', same)).toBe('disabled')
    expect(nextUsableMode('disabled', same)).toBe('manual')
    expect(nextUsableMode('manual', same)).toBe('auto')

    const compare = [axial(10, 2), axial(10, 5, 0, { studyUid: 'PRIOR' })]
    expect(nextUsableMode('manual', compare)).toBe('disabled')
    expect(nextUsableMode('disabled', compare)).toBe('manual')
    // A stored Auto shows as Disabled here, so F5 goes to Manual (not to a second Disabled).
    expect(nextUsableMode('auto', compare)).toBe('manual')

    // Nothing linkable (axial | coronal): stays Disabled.
    expect(nextUsableMode('auto', [axial(10, 2), coronal(10)])).toBe('disabled')
  })

  it('menu text is RadiAnt\'s', () => {
    expect(syncModeLabel('auto')).toBe('Toggle series synchronization [Auto]')
    expect(syncModeLabel('manual')).toBe('Toggle series synchronization [Manual]')
    expect(syncModeLabel('disabled')).toBe('Toggle series synchronization [Disabled]')
  })

  it('shows Disabled with one pane or when no two panes can be linked (axial | sagittal)', () => {
    expect(displayedMode('auto', [axial(10, 2)])).toBe('disabled')
    expect(displayedMode('auto', [axial(10, 2), coronal(10)])).toBe('disabled')
    expect(displayedMode('auto', [axial(10, 2), axial(10, 2)])).toBe('auto')
    expect(displayedMode('manual', [axial(10, 2), axial(10, 5, 0, { studyUid: 'PRIOR' })])).toBe('manual')
  })
})

describe('Auto slice position', () => {
  it('links same-study parallel panes only', () => {
    expect(sliceLinked(axial(10, 2), axial(10, 2), 'auto')).toBe(true)
    expect(sliceLinked(axial(10, 2), coronal(10), 'auto')).toBe(false) // regression: sagittal/coronal jumped
    expect(sliceLinked(axial(10, 2), axial(10, 2, 0, { studyUid: 'PRIOR' }), 'auto')).toBe(false)
    expect(sliceLinked(axial(10, 2), axial(10, 2), 'disabled')).toBe(false)
  })

  it('uses FrameOfReferenceUID when both panes have it', () => {
    const a = axial(10, 2, 0, { frameOfReferenceUid: 'F1' })
    expect(sliceLinked(a, axial(10, 2, 0, { frameOfReferenceUid: 'F1', studyUid: 'OTHER' }), 'auto')).toBe(true)
    expect(sliceLinked(a, axial(10, 2, 0, { frameOfReferenceUid: 'F2' }), 'auto')).toBe(false)
  })

  it('topogram / no plane data is not linked in Auto', () => {
    const noPlanes: SyncPane = { ...axial(1, 1), normal: null, positions: [null] }
    expect(sliceLinked(axial(10, 2), noPlanes, 'auto')).toBe(false)
  })

  it('2.5 mm source → 5 mm target moves every 2 images (nearest position)', () => {
    const thin = axial(120, 2.5)
    const thick = axial(60, 5)
    expect([16, 17, 18, 19].map((i) => autoSliceTarget(thin, i, thick))).toEqual([8, 8, 9, 9])
  })

  it('matches by position even when the target stack runs the other way', () => {
    const up = axial(10, 2) // z 0..18
    const down = axial(10, -2, 18) // z 18..0
    expect(autoSliceTarget(up, 0, down)).toBe(9)
    expect(autoSliceTarget(up, 9, down)).toBe(0)
  })

  it('clamps to the first/last slice outside the target range', () => {
    const long = axial(100, 1)
    const short = axial(10, 1, 40)
    expect(autoSliceTarget(long, 0, short)).toBe(0)
    expect(autoSliceTarget(long, 99, short)).toBe(9)
  })
})

describe('Manual slice position', () => {
  it('keeps the offset (RadiAnt: 137/147 → 138/148 → 141/151)', () => {
    const a = axial(239, 2)
    const b = axial(239, 2)
    expect(manualSliceTarget(a, 136, 137, b, 146)).toBe(147)
    expect(manualSliceTarget(a, 137, 140, b, 147)).toBe(150)
    expect(manualSliceTarget(b, 150, 153, a, 140)).toBe(143) // either pane drives
  })

  it('moves by distance when thicknesses differ, and links a prior study', () => {
    const current = axial(120, 2.5)
    const prior = axial(60, 5, 40, { studyUid: 'PRIOR' })
    expect(sliceLinked(current, prior, 'manual')).toBe(true)
    expect(manualSliceTarget(current, 10, 12, prior, 20)).toBe(21) // 5 mm on both
  })

  it('steps by images without plane data', () => {
    const p: SyncPane = { studyUid: 'S', frameOfReferenceUid: null, modality: 'US', normal: null, positions: Array(30).fill(null) }
    expect(sliceLinked(p, p, 'manual')).toBe(true)
    expect(manualSliceTarget(p, 3, 5, p, 10)).toBe(12)
    expect(manualSliceTarget(p, 3, 5, p, 29)).toBe(29)
  })
})

describe('zoom & pan, window', () => {
  it('zoom & pan only between parallel panes of the same study in Auto', () => {
    expect(zoomPanLinked(axial(10, 2), axial(10, 5), 'auto')).toBe(true)
    expect(zoomPanLinked(axial(10, 2), coronal(10), 'auto')).toBe(false)
    expect(zoomPanLinked(axial(10, 2), axial(10, 2, 0, { studyUid: 'PRIOR' }), 'auto')).toBe(false)
    expect(zoomPanLinked(axial(10, 2), axial(10, 2, 0, { studyUid: 'PRIOR' }), 'manual')).toBe(true)
  })

  it('window only between panes of the same modality, also axial → sagittal', () => {
    expect(windowLinked(axial(10, 2), coronal(10), 'auto')).toBe(true)
    expect(windowLinked(axial(10, 2), axial(10, 2, 0, { modality: 'MR' }), 'auto')).toBe(false)
    expect(windowLinked(axial(10, 2), axial(10, 2), 'disabled')).toBe(false)
  })
})

describe('settings', () => {
  afterEach(() => localStorage.clear())

  it('defaults to Auto with slice and zoom & pan on, window off', () => {
    expect(loadSyncSettings()).toEqual(DEFAULT_SYNC)
    expect(DEFAULT_SYNC.options).toEqual({ slice: true, zoomPan: true, window: false })
  })

  it('round-trips and ignores bad values', () => {
    saveSyncSettings({ mode: 'manual', options: { slice: false, zoomPan: true, window: true } })
    expect(loadSyncSettings()).toEqual({ mode: 'manual', options: { slice: false, zoomPan: true, window: true } })
    localStorage.setItem('telerad.seriesSync', '{"mode":"weird","options":{"slice":"x"}}')
    expect(loadSyncSettings()).toEqual(DEFAULT_SYNC)
  })
})

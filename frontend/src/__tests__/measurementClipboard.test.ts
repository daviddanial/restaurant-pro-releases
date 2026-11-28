import { afterEach, describe, expect, it } from 'vitest'
import {
  _resetClipboardForTests,
  clearMeasureClipboard,
  getClipboard,
  placePoints,
  setClipboard,
  type ClipItem,
  type Vec3,
} from '../measurementClipboard'

const AXIAL: Vec3 = [0, 0, 1]
const SAG: Vec3 = [1, 0, 0]

const item = (over: Partial<ClipItem> = {}): ClipItem => ({
  toolName: 'EllipticalROI',
  metadata: {},
  handles: {},
  label: '',
  world: [[10, 20, 50], [30, 40, 50]],
  image: [[5, 6], [7, 8]],
  studyUid: 'S1',
  normal: AXIAL,
  ...over,
})

const pixelToWorld = (ij: [number, number]): Vec3 => [ij[0] * 2, ij[1] * 2, 999]

afterEach(() => { sessionStorage.clear(); _resetClipboardForTests() })

describe('paste placement (RadiAnt 2026.1)', () => {
  it('same study, parallel planes: same patient position on the slice the pane shows', () => {
    const pts = placePoints(item(), { studyUid: 'S1', normal: AXIAL, origin: [0, 0, 80], imageToWorld: pixelToWorld })
    expect(pts).toEqual([[10, 20, 80], [30, 40, 80]])
  })

  it('another orientation (axial → sagittal reformat): same pixel position, as RadiAnt does', () => {
    const pts = placePoints(item(), { studyUid: 'S1', normal: SAG, origin: [0, 0, 0], imageToWorld: pixelToWorld })
    expect(pts).toEqual([[10, 12, 999], [14, 16, 999]])
  })

  it('another study (prior): same pixel position', () => {
    const pts = placePoints(item(), { studyUid: 'PRIOR', normal: AXIAL, origin: [0, 0, 0], imageToWorld: pixelToWorld })
    expect(pts[0]).toEqual([10, 12, 999])
  })
})

describe('clipboard store', () => {
  it('kept for the tab session, cleared at logout', () => {
    setClipboard([item()])
    _resetClipboardForTests()
    expect(getClipboard()).toHaveLength(1) // reloaded from sessionStorage
    clearMeasureClipboard()
    expect(getClipboard()).toEqual([])
    expect(sessionStorage.getItem('telerad.measureClipboard')).toBeNull()
  })
})

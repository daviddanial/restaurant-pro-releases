import { describe, expect, it, vi } from 'vitest'

// Cornerstone's annotation store, reduced to what the MPR helpers use.
const store = new Map<string, { annotationUID: string; metadata: { toolName: string; viewPlaneNormal: number[] }; data: { handles: { points: number[][] } } }>()
vi.mock('@cornerstonejs/tools', () => {
  class Base { static toolName = 'Base' }
  return {
    AngleTool: Base, ArrowAnnotateTool: Base, EllipticalROITool: Base, LengthTool: Base, RectangleROITool: Base,
    addTool: vi.fn(), removeTool: vi.fn(),
    annotation: { state: { getAllAnnotations: () => [...store.values()], removeAnnotation: (uid: string) => { store.delete(uid) } } },
  }
})

const { MPR_MEASURE_MENU, mprAreaTextLines, mprMeasureTools, planeChanged, removeAllOf, removeOnPlane } = await import('../cornerstone/mprMeasureTools')

const add = (uid: string, toolName: string, normal: number[], p: number[]) =>
  store.set(uid, { annotationUID: uid, metadata: { toolName, viewPlaneNormal: normal }, data: { handles: { points: [p] } } })

describe('3D MPR measurements (RadiAnt)', () => {
  it("RadiAnt's menu: Length L, Ellipse E, Rectangle U, Closed polygon G, Open polygon O, Angle A, Arrow Y", () => {
    expect(MPR_MEASURE_MENU.map((m) => `${m.label} ${m.key}`)).toEqual([
      'Length L', 'Ellipse E', 'Rectangle U', 'Closed polygon G', 'Open polygon O', 'Angle A', 'Arrow Y',
    ])
  })

  it('each window has its own tool names (never the main viewer’s)', () => {
    const a = mprMeasureTools('w1').names
    const b = mprMeasureTools('w2').names
    expect(a.length).toBe('MprLength-w1')
    expect(new Set([...Object.values(a), ...Object.values(b)]).size).toBe(10)
  })

  it('a pane that leaves its slice loses the measurements on that slice only', () => {
    store.clear()
    const ax = [0, 0, 1]
    add('on', 'MprLength-w1', ax, [10, 10, 50])
    add('other-slice', 'MprLength-w1', ax, [10, 10, 52])
    add('other-pane', 'MprEllipse-w1', [1, 0, 0], [50, 10, 10])
    add('other-window', 'MprLength-w2', ax, [10, 10, 50])
    const names = Object.values(mprMeasureTools('w1').names)
    expect(removeOnPlane(names, { normal: ax, point: [0, 0, 50] })).toBe(1)
    expect([...store.keys()].sort()).toEqual(['other-pane', 'other-slice', 'other-window'])
    expect(removeAllOf(names)).toBe(2)
    expect([...store.keys()]).toEqual(['other-window'])
  })

  it('scrolling or turning the plane counts as leaving it; zoom / pan (same plane) does not', () => {
    const p = { normal: [0, 0, 1], point: [0, 0, 50] }
    expect(planeChanged(p, { normal: [0, 0, 1], point: [30, -20, 50] })).toBe(false)
    expect(planeChanged(p, { normal: [0, 0, 1], point: [0, 0, 51.5] })).toBe(true)
    expect(planeChanged(p, { normal: [0, 0.1, 0.995], point: [0, 0, 50] })).toBe(true)
  })

  it('area label without the pixel count (RadiAnt MPR)', () => {
    const stats = { mean: -112.82, stdDev: 396.37, max: 140, min: -1062, area: 2058, areaUnit: 'mm²', pointsInShape: { length: 8025 } }
    const lines = mprAreaTextLines({ cachedStats: { t: stats as never } }, 't') ?? []
    expect(lines.join(' | ')).not.toMatch(/px/)
    expect(lines[lines.length - 1]).toMatch(/^Area=20\.58 cm²$/)
  })
})

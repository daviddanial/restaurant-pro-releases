import { describe, expect, it, vi } from 'vitest'

vi.mock('@cornerstonejs/tools', () => ({ ProbeTool: class {}, utilities: {} }))
vi.mock('@cornerstonejs/core', () => ({ utilities: {} }))

const { pointInLabel } = await import('../cornerstone/stackProbeTool')

function setup() {
  const element = document.createElement('div')
  element.innerHTML = '<svg class="svg-layer"><g data-annotation-uid="p1"><text>69.0 HU</text></g><g data-annotation-uid="p1"><circle/></g></svg>'
  const rect = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON: () => ({}) })
  element.getBoundingClientRect = () => rect(100, 50, 800, 600) as DOMRect
  ;(element.querySelector('g[data-annotation-uid="p1"]') as Element).getBoundingClientRect = () => rect(354, 450, 50, 14) as DOMRect
  return element
}

describe('probe label hit test (Bug B)', () => {
  it('a click on the value label counts as a hit', () => {
    const el = setup()
    expect(pointInLabel(el, 'p1', [254 + 20, 400 + 7])).toBe(true) // canvas = client − element origin
  })
  it('outside the label, or another annotation, does not', () => {
    const el = setup()
    expect(pointInLabel(el, 'p1', [10, 10])).toBe(false)
    expect(pointInLabel(el, 'other', [274, 407])).toBe(false)
    expect(pointInLabel(el, undefined, [274, 407])).toBe(false)
  })
})

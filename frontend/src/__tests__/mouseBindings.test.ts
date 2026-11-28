import { afterEach, describe, expect, it } from 'vitest'
import {
  RADIANT_DEFAULTS,
  _resetMouseStoreForTests,
  assign,
  assignTool,
  browseImagesPerPixel,
  getMouseState,
  loadMouseState,
  resetMouseButtons,
  slotForPointer,
  slotsOf,
  slotsText,
} from '../mouseBindings'

afterEach(() => { sessionStorage.clear(); _resetMouseStoreForTests() })

describe('RadiAnt mouse bindings', () => {
  it('defaults: left Browse, middle W/L, right Zoom, Alt+left measurement, Shift+left Pan', () => {
    expect(RADIANT_DEFAULTS).toEqual({ left: 'browse', middle: 'window', right: 'zoom', band1: 'measure', band2: 'pan' })
    expect(getMouseState().bindings).toEqual(RADIANT_DEFAULTS)
  })

  it('right-click Pan: pink moves to Pan (blue + pink), Zoom loses it', () => {
    const b = assign(RADIANT_DEFAULTS, 'right', 'pan')
    expect(slotsOf(b, 'pan')).toEqual(['right', 'band2'])
    expect(slotsOf(b, 'zoom')).toEqual([])
    expect(slotsText(b, 'pan')).toBe('Mouse: right, Shift+left')
  })

  it('middle-click Zoom: green moves from W/L to Zoom; a tool can own several slots', () => {
    const b = assign(assign(RADIANT_DEFAULTS, 'middle', 'zoom'), 'left', 'measure')
    expect(slotsOf(b, 'zoom')).toEqual(['middle', 'right'])
    expect(slotsOf(b, 'window')).toEqual([])
    expect(slotsOf(b, 'measure')).toEqual(['left', 'band1'])
  })

  it('the measurement family keeps its slots when Length becomes Ellipse', () => {
    assignTool('left', 'measure', 'length')
    assignTool('left', 'measure', 'ellipse')
    expect(getMouseState()).toMatchObject({ measure: 'ellipse' })
    expect(slotsOf(getMouseState().bindings, 'measure')).toEqual(['left', 'band1'])
  })

  it('kept for the browser session; Reset mouse buttons restores RadiAnt defaults', () => {
    assignTool('right', 'pan')
    expect(loadMouseState().bindings.right).toBe('pan')
    resetMouseButtons()
    expect(getMouseState().bindings).toEqual(RADIANT_DEFAULTS)
    sessionStorage.setItem('telerad.mouseBindings', '{"v":99,"bindings":{"left":"pan"}}')
    expect(loadMouseState().bindings).toEqual(RADIANT_DEFAULTS)
  })

  it('pointer → slot (Shift = blue, Alt = purple, Ctrl+left = window drag)', () => {
    const p = (button: number, m: Partial<{ shiftKey: boolean; altKey: boolean; ctrlKey: boolean }> = {}) =>
      slotForPointer({ button, shiftKey: false, altKey: false, ctrlKey: false, ...m })
    expect(p(0)).toBe('left')
    expect(p(1)).toBe('middle')
    expect(p(2)).toBe('right')
    expect(p(0, { shiftKey: true })).toBe('band2')
    expect(p(0, { altKey: true })).toBe('band1')
    expect(p(0, { ctrlKey: true })).toBe('ctrlWindow')
    expect(p(2, { shiftKey: true })).toBeNull()
  })

  it('Browse drag speeds up like RadiAnt (10 / 100 / 200 px in 10 steps ~21 ms apart → about 2 / 30 / 80 images)', () => {
    const images = (px: number) => px * browseImagesPerPixel(px / 0.21)
    expect(Math.round(images(10))).toBe(2)
    expect(Math.round(images(100))).toBe(30)
    expect(Math.round(images(200))).toBe(80)
  })
})

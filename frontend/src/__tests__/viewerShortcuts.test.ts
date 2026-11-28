import { describe, expect, it } from 'vitest'
import {
  EDIT_MEASUREMENTS_MENU,
  MEASURE_TOOL_MENU,
  TRANSFORMATIONS_MENU,
  ZOOM_MENU,
  seriesStepTarget,
  VIEWER_SHORTCUTS,
  comboMatches,
  comboText,
  findShortcut,
  getShortcut,
  shortcutText,
  type KeyLike,
} from '../viewerShortcuts'

const key = (code: string, mods: Partial<Omit<KeyLike, 'code'>> = {}): KeyLike => ({
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
})

describe('Edit measurements › matches RadiAnt 2026.1', () => {
  it('has the same entries, order, separators and key text', () => {
    const rows = EDIT_MEASUREMENTS_MENU.map((id) =>
      id === '-' ? '-' : `${getShortcut(id).label} | ${shortcutText(id, false)}`)
    expect(rows).toEqual([
      'Copy selected | Ctrl+C',
      'Copy all | Ctrl+Shift+C',
      'Paste | Ctrl+V',
      'Duplicate in other panels | Ctrl+Shift+D',
      'Duplicate in all images of the series | Shift+Alt+D',
      '-',
      'Delete selected | Del',
      'Delete all in current image | Ctrl+Del',
      'Delete all in current series | Ctrl+Shift+Del',
      'Delete in all visible panels | Shift+Del',
      '-',
      'Decrease font size | Ctrl+Shift+-',
      'Increase font size | Ctrl+Shift++',
    ])
  })

  it('lists the measurement tools in RadiAnt order with their keys', () => {
    expect(MEASURE_TOOL_MENU.map((id) => `${getShortcut(id).label} ${shortcutText(id, false)}`)).toEqual([
      'Length L',
      'Ellipse E',
      'Angle A',
      'Cobb angle C',
      'HU probe H',
    ])
    expect(getShortcut('tool.probe').telerad).toBe(true)
  })
})

describe('RadiAnt 2026.1 menus and keys (checked 2026-11-27)', () => {
  const rows = (table: readonly string[]) => table.map((id) => (id === '-' ? '-' : `${getShortcut(id as never).label} | ${shortcutText(id as never, false)}`))

  it('Transformations ▾ matches RadiAnt (Ctrl+[ is counter-clockwise)', () => {
    expect(rows(TRANSFORMATIONS_MENU)).toEqual([
      'Rotate 90° CCW | Ctrl+[',
      'Rotate 90° CW | Ctrl+]',
      'Rotate 180° | ',
      '-',
      'Flip horizontal | Ctrl+Shift+[',
      'Flip vertical | Ctrl+Shift+]',
      '-',
      'Clear transformations | Ctrl+Shift+\\',
    ])
  })

  it('Zoom ▾ matches RadiAnt', () => {
    expect(rows(ZOOM_MENU)).toEqual([
      'Fill viewport | Ctrl+0',
      '-',
      '100% | Ctrl+1',
      '200% | Ctrl+2',
      '400% | Ctrl+3',
      '800% | Ctrl+4',
      '-',
      'Zoom in | Ctrl++',
      'Zoom out | Ctrl+-',
    ])
  })

  it('arrows, pages, Home/End, M, B, F1, Ctrl+P', () => {
    const id = (code: string, mods: Partial<Omit<KeyLike, 'code'>> = {}) => findShortcut(key(code, mods), false)?.id
    expect(id('ArrowUp')).toBe('nav.prevImage')
    expect(id('ArrowDown')).toBe('nav.nextImage')
    expect(id('ArrowLeft')).toBe('nav.prevSeries')
    expect(id('ArrowRight')).toBe('nav.nextSeries')
    expect(id('PageUp')).toBe('nav.skipBack')
    expect(id('PageDown')).toBe('nav.skipForward')
    expect(id('Home')).toBe('nav.firstSeries')
    expect(id('End')).toBe('nav.lastSeries')
    expect(id('KeyM')).toBe('tool.pan')
    expect(id('KeyB')).toBe('tool.browse')
    expect(id('KeyP')).toBeUndefined() // RadiAnt P = Pencil (not built); Pan moved to M
    expect(id('F1')).toBe('help.online')
    expect(id('Slash', { shiftKey: true })).toBe('help.shortcuts')
    expect(shortcutText('help.shortcuts', false)).toBe('?')
    expect(id('BracketLeft')).toBe('transform.rotateCcw') // plain [ kept for Telerad users
    expect(id('Digit0')).toBe('wl.default') // RadiAnt 0 = Default window; Fill viewport is Ctrl+0
    expect(id('Digit0', { ctrlKey: true })).toBe('zoom.fill')
    expect(id('Digit1')).toBe('wl.full')
    expect(id('Digit7')).toBe('wl.preset')
    expect(id('Numpad5')).toBe('wl.preset')
    expect(id('F11')).toBe('view.invert')
    expect(id('KeyI')).toBe('view.invert')
    expect(id('F11', { ctrlKey: true })).toBe('wl.custom')
  })

  it('series steps stop at the ends like RadiAnt', () => {
    expect(seriesStepTarget(2, 6, 'next')).toBe(3)
    expect(seriesStepTarget(5, 6, 'next')).toBe(5)
    expect(seriesStepTarget(0, 6, 'prev')).toBe(0)
    expect(seriesStepTarget(3, 6, 'first')).toBe(0)
    expect(seriesStepTarget(3, 6, 'last')).toBe(5)
    expect(seriesStepTarget(0, 0, 'next')).toBe(0)
  })
})

describe('key matching', () => {
  it('Ctrl+C does not select the Cobb tool; plain C still does', () => {
    expect(findShortcut(key('KeyC', { ctrlKey: true }), false)?.id).toBe('measure.copySelected')
    expect(findShortcut(key('KeyC'), false)?.id).toBe('tool.cobb')
    expect(findShortcut(key('KeyC', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.copyAll')
  })

  it('letter tools ignore Alt, Shift and Meta combinations', () => {
    expect(findShortcut(key('KeyL', { altKey: true }), false)).toBeUndefined()
    expect(findShortcut(key('KeyL', { shiftKey: true }), false)).toBeUndefined()
    expect(findShortcut(key('KeyL', { metaKey: true }), false)).toBeUndefined()
    expect(findShortcut(key('KeyR', { ctrlKey: true }), false)).toBeUndefined() // browser reload stays
    expect(findShortcut(key('KeyP', { ctrlKey: true }), false)?.id).toBe('file.print')
  })

  it('tells the four Delete variants apart', () => {
    expect(findShortcut(key('Delete'), false)?.id).toBe('measure.deleteSelected')
    expect(findShortcut(key('Backspace'), false)?.id).toBe('measure.deleteSelected')
    expect(findShortcut(key('Delete', { ctrlKey: true }), false)?.id).toBe('measure.deleteImage')
    expect(findShortcut(key('Delete', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.deleteSeries')
    expect(findShortcut(key('Delete', { shiftKey: true }), false)?.id).toBe('measure.deleteVisible')
  })

  it('font size on Ctrl+Shift+- / Ctrl+Shift+= (and numpad); Ctrl+ +/- and plain +/- zoom', () => {
    expect(findShortcut(key('Minus', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.fontSmaller')
    expect(findShortcut(key('Equal', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.fontLarger')
    expect(findShortcut(key('NumpadAdd', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.fontLarger')
    expect(findShortcut(key('Equal', { ctrlKey: true }), false)?.id).toBe('zoom.in')
    expect(findShortcut(key('Minus', { ctrlKey: true }), false)?.id).toBe('zoom.out')
    expect(findShortcut(key('Equal', { shiftKey: true }), false)?.id).toBe('zoom.in')
    expect(findShortcut(key('Minus'), false)?.id).toBe('zoom.out')
  })

  it('Shift+Alt+D duplicates in the series', () => {
    expect(findShortcut(key('KeyD', { shiftKey: true, altKey: true }), false)?.id).toBe('measure.duplicateSeries')
    expect(findShortcut(key('KeyD', { ctrlKey: true, shiftKey: true }), false)?.id).toBe('measure.duplicatePanels')
  })

  it('on macOS ⌘ counts as Ctrl and is shown as ⌘', () => {
    expect(comboMatches(key('KeyC', { metaKey: true }), { code: 'KeyC', ctrl: true }, true)).toBe(true)
    expect(comboMatches(key('KeyC', { metaKey: true }), { code: 'KeyC', ctrl: true }, false)).toBe(false)
    expect(comboText({ code: 'Delete', ctrl: true, shift: true }, true)).toBe('⌘+Shift+Del')
  })

  it('has no key combination bound to two commands', () => {
    const seen = new Map<string, string>()
    for (const s of VIEWER_SHORTCUTS) {
      for (const c of s.combos) {
        const sig = `${c.ctrl ? 'C' : ''}${c.shift ? 'S' : ''}${c.alt ? 'A' : ''}-${c.code}`
        expect(seen.get(sig), `${sig} bound to ${seen.get(sig)} and ${s.id}`).toBeUndefined()
        seen.set(sig, s.id)
      }
    }
  })
})

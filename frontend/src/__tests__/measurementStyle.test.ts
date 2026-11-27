import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FONT_PX,
  radiantEllipseLines,
  radiantLengthLines,
  radiantToolStyle,
  sig4,
  stepFontSize,
} from '../measurementStyle'

describe('RadiAnt measurement labels', () => {
  it('formats the ellipse like RadiAnt (study P04, image 51)', () => {
    expect(radiantEllipseLines({
      mean: 65.6491,
      stdDev: 20.7812,
      max: 157,
      min: 3,
      area: 646.2,
      areaUnit: 'mm²',
      statsArray: [{ name: 'count', value: 2295 }],
    })).toEqual(['Mean=65.65 SD=20.78', 'Max=157 Min=3', 'Area=6.462 cm² (2295 px)'])
  })

  it('handles negative HU, missing pixel count and uncalibrated images', () => {
    expect(radiantEllipseLines({ mean: -23.04, stdDev: 5, max: 10.6, min: -40.4, area: 12.5, areaUnit: 'px²' }))
      .toEqual(['Mean=-23.04 SD=5.000', 'Max=11 Min=-40', 'Area=12.50 px²'])
  })

  it('returns nothing until stats are computed', () => {
    expect(radiantEllipseLines(undefined)).toEqual([])
    expect(radiantEllipseLines({ area: null, mean: null })).toEqual([])
  })

  it('shows length in centimetres with 2 decimals', () => {
    expect(radiantLengthLines({ length: 33.27, unit: 'mm' })).toEqual(['3.33 cm'])
    expect(radiantLengthLines({ length: 120, unit: 'px' })).toEqual(['120.00 px'])
    expect(radiantLengthLines({ length: null })).toBeUndefined()
  })

  it('sig4 never uses exponent notation', () => {
    expect(sig4(6.4621)).toBe('6.462')
    expect(sig4(1234.5)).toBe('1235')
    expect(sig4(99999.4)).toBe('99999')
    expect(sig4(0)).toBe('0')
  })
})

describe('measurement font size', () => {
  it('steps 10 → 12 → 14 → 16 → 18 → 22 and stops at the ends', () => {
    expect(stepFontSize(DEFAULT_FONT_PX, 1)).toBe(16)
    expect(stepFontSize(18, 1)).toBe(22)
    expect(stepFontSize(22, 1)).toBe(22)
    expect(stepFontSize(10, -1)).toBe(10)
    expect(stepFontSize(13, -1)).toBe(12) // unknown value restarts from the default
  })

  it('uses the font size and RadiAnt colours (green outline, red box when selected)', () => {
    const s = radiantToolStyle(18)
    expect(s.textBoxFontSize).toBe('18px')
    expect(s.color).toBe(s.colorSelected)
    expect(s.colorHighlighted).toBe('rgb(255, 255, 0)')
    expect(s.textBoxBackgroundSelected).not.toBe(s.textBoxBackground)
  })
})

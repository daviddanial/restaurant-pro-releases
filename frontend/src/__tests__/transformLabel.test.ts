import { describe, expect, it } from 'vitest'
import { transformLabel } from '../components/DicomViewport'

describe('HUD transformation label (RadiAnt wording)', () => {
  it('matches RadiAnt labels', () => {
    expect(transformLabel(0, false, false)).toBe('')
    expect(transformLabel(90, false, false)).toBe('R: 90° CW')
    expect(transformLabel(180, false, false)).toBe('R: 180°')
    expect(transformLabel(270, false, false)).toBe('R: 90° CCW')
    expect(transformLabel(-90, false, false)).toBe('R: 90° CCW')
    expect(transformLabel(0, true, false)).toBe('F: H')
    expect(transformLabel(0, false, true)).toBe('F: V')
  })
})

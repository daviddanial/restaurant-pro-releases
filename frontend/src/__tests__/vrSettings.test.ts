import { describe, expect, it } from 'vitest'
import { DEFAULT_PROGRESSIVE, PROGRESSIVE_OPTIONS, interactiveSampleMultiplier, loadProgressive, saveProgressive } from '../vrSettings'

describe('3D VR Settings: progressive rendering (RadiAnt)', () => {
  it('three choices in RadiAnt order; coarser while moving the more performance is favoured', () => {
    expect(PROGRESSIVE_OPTIONS.map((o) => o.label)).toEqual(['Favor performance', 'Balanced', 'Favor resolution'])
    expect(interactiveSampleMultiplier('performance')).toBeGreaterThan(interactiveSampleMultiplier('balanced'))
    expect(interactiveSampleMultiplier('resolution')).toBe(1)
  })

  it('the choice is kept; unknown or unreadable storage falls back to the default', () => {
    const m = new Map<string, string>()
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    expect(loadProgressive(st)).toBe(DEFAULT_PROGRESSIVE)
    saveProgressive('resolution', st)
    expect(loadProgressive(st)).toBe('resolution')
    m.set('telerad.vr3d.progressive', 'nonsense')
    expect(loadProgressive(st)).toBe(DEFAULT_PROGRESSIVE)
    expect(loadProgressive({ getItem: () => { throw new Error('blocked') } })).toBe(DEFAULT_PROGRESSIVE)
  })
})

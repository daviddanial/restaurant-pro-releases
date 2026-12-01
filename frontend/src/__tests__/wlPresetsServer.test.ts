import { describe, expect, it } from 'vitest'
import { resolvePresets, type UserPreset } from '../wlPresets'

const u = (id: string, name: string, key: number | null, center = 1, width = 2, modality = 'CT'): UserPreset => ({ id, modality, name, center, width, key })

describe('window presets: own, hospital, RadiAnt (card 5.5)', () => {
  it('on the same key the user’s own wins, then the hospital’s, then the built-in', () => {
    const hospital = [u('h1', 'Stroke', 8, 35, 40), u('h2', 'Liver', 9, 80, 150), u('h3', 'Subdural', null, 75, 215)]
    const mine = [u('m1', 'My liver', 9, 90, 160)]
    const list = resolvePresets('CT', mine, hospital)
    const byKey = (k: number) => list.find((p) => p.key === k)
    expect(byKey(8)).toMatchObject({ name: 'Stroke', source: 'hospital' })
    expect(byKey(9)).toMatchObject({ name: 'My liver', source: 'user' })
    expect(byKey(2)).toMatchObject({ name: 'CT Abdomen', source: 'builtin' })
    expect(list.filter((p) => p.key === 9)).toHaveLength(1)
    expect(list.map((p) => p.name)).toContain('Subdural')
    expect(list.map((p) => p.name)).not.toContain('Liver')
  })

  it('a hospital’s preset for another modality is not shown; no hospital → as before', () => {
    const list = resolvePresets('CT', [], [u('h', 'MR thing', 5, 1, 2, 'MR')])
    expect(list.find((p) => p.key === 5)?.source).toBe('builtin')
    expect(resolvePresets('CT', []).map((p) => p.name)).toEqual(resolvePresets('CT', [], []).map((p) => p.name))
  })
})

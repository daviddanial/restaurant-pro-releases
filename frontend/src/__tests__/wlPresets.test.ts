import { afterEach, describe, expect, it } from 'vitest'
import {
  deleteUserPreset,
  fullDynamicWindow,
  loadUserPresets,
  minMaxToWindow,
  presetForKey,
  resolvePresets,
  saveUserPresets,
  upsertUserPreset,
  windowHudText,
  windowToMinMax,
  type UserPreset,
} from '../wlPresets'

const ids = () => { let n = 0; return () => `id${++n}` }

describe('RadiAnt 2026.1 built-in presets (checked on P04 / P13)', () => {
  it('CT keys 2–7 with RadiAnt names and values; 8 and 9 empty', () => {
    const ct = resolvePresets('CT', [])
    expect(ct.map((p) => `${p.key} ${p.name} ${p.center}/${p.width}`)).toEqual([
      '2 CT Abdomen 60/400',
      '3 CT Angio 300/600',
      '4 CT Bone 300/1500',
      '5 CT Brain 40/80',
      '6 CT Chest 40/400',
      '7 CT Lungs -400/1500',
    ])
    expect(presetForKey(ct, 8)).toBeUndefined()
  })

  it('MR keys 2–9 are [20/40] … [2560/5120] with no HUD label', () => {
    const mr = resolvePresets('mr', [])
    expect(mr.map((p) => `${p.key} ${p.name}`)).toEqual([
      '2 [20/40]', '3 [40/80]', '4 [80/160]', '5 [160/320]', '6 [320/640]', '7 [640/1280]', '8 [1280/2560]', '9 [2560/5120]',
    ])
    expect(presetForKey(mr, 5)).toMatchObject({ center: 160, width: 320, showLabel: false })
  })

  it('other modalities have no built-ins', () => {
    expect(resolvePresets('DX', [])).toEqual([])
    expect(resolvePresets(null, [])).toEqual([])
  })
})

describe('user presets', () => {
  afterEach(() => localStorage.clear())

  it('a user preset on a built-in key takes its place; deleting it brings the built-in back (Telerad)', () => {
    let list: UserPreset[] = upsertUserPreset([], { modality: 'CT', name: 'Liver', center: 80, width: 150, key: 2 }, ids())
    const ct = resolvePresets('CT', list)
    expect(presetForKey(ct, 2)).toMatchObject({ name: 'Liver', center: 80, width: 150, builtin: false })
    expect(ct.some((p) => p.name === 'CT Abdomen')).toBe(false)
    list = deleteUserPreset(list, list[0].id)
    expect(presetForKey(resolvePresets('CT', list), 2)?.name).toBe('CT Abdomen')
  })

  it('a free key adds to the list (RadiAnt: Stroke on 8 after CT Lungs); presets stay per modality', () => {
    const list = upsertUserPreset([], { modality: 'CT', name: 'Stroke', center: 35, width: 40, key: 8 }, ids())
    expect(resolvePresets('CT', list).map((p) => p.name).slice(-2)).toEqual(['CT Lungs', 'Stroke'])
    expect(resolvePresets('MR', list).some((p) => p.name === 'Stroke')).toBe(false)
  })

  it('Add with an existing name updates it; a key belongs to one user preset only', () => {
    const next = ids()
    let list = upsertUserPreset([], { modality: 'CT', name: 'Stroke', center: 35, width: 40, key: 8 }, next)
    list = upsertUserPreset(list, { modality: 'CT', name: 'stroke', center: 36, width: 41, key: 8 }, next)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ center: 36, width: 41 })
    list = upsertUserPreset(list, { modality: 'CT', name: 'Subdural', center: 75, width: 215, key: 8 }, next)
    expect(list.find((p) => p.name.toLowerCase() === 'stroke')?.key).toBeNull()
    expect(list.find((p) => p.name === 'Subdural')?.key).toBe(8)
  })

  it('rejects empty names and width ≤ 0; storage round-trips and drops bad rows', () => {
    expect(upsertUserPreset([], { modality: 'CT', name: ' ', center: 1, width: 2, key: null })).toEqual([])
    expect(upsertUserPreset([], { modality: 'CT', name: 'x', center: 1, width: 0, key: null })).toEqual([])
    const list = upsertUserPreset([], { modality: 'CT', name: 'Liver', center: 80, width: 150, key: 9 }, ids())
    saveUserPresets(list)
    expect(loadUserPresets()).toEqual(list)
    localStorage.setItem('telerad.wlPresets', JSON.stringify([{ id: 'a', name: 'bad', modality: 'CT', center: 1, width: -5, key: 3 }]))
    expect(loadUserPresets()).toEqual([])
  })
})

describe('window maths and HUD', () => {
  it('Full dynamic like RadiAnt (min −8192, max 1706 → WL −3243 WW 9899)', () => {
    expect(fullDynamicWindow(-8192, 1706)).toEqual({ center: -3243, width: 9899 })
  })

  it('Min/Max like RadiAnt Custom window (40/80 ↔ 0..80)', () => {
    expect(windowToMinMax({ center: 40, width: 80 })).toEqual({ min: 0, max: 80 })
    expect(minMaxToWindow(0, 80)).toEqual({ center: 40, width: 80 })
  })

  it('HUD text: label while the window matches, none after a drag, N when negative', () => {
    const tag = { label: 'CT Brain', center: 40, width: 80 }
    expect(windowHudText({ center: 40, width: 80 }, tag, false)).toBe('WL: 40 WW: 80 [CT Brain]')
    expect(windowHudText({ center: 30, width: 100 }, tag, false)).toBe('WL: 30 WW: 100')
    expect(windowHudText({ center: 90, width: 190 }, { label: 'D', center: 90, width: 190 }, true)).toBe('WL: 90 WW: 190 [D] N')
    expect(windowHudText({ center: 20, width: 40 }, { label: null, center: 20, width: 40 }, false)).toBe('WL: 20 WW: 40')
  })
})

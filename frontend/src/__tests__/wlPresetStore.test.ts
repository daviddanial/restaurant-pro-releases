import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { path: string; method: string; body?: unknown }[] = []
let server: { presets: unknown[]; saved: boolean } = { presets: [], saved: false }
vi.mock('../api', () => ({
  api: vi.fn(async (path: string, opts: RequestInit = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body ? JSON.parse(String(opts.body)) : undefined })
    if (path === '/api/wl-presets/mine' && (opts.method ?? 'GET') === 'GET') return server
    if (path.endsWith('/wl-presets') && path.startsWith('/api/studies/')) {
      return { tenantId: 't1', hospitalName: 'Demo General Hospital', presets: [{ id: 'h1', modality: 'CT', name: 'Stroke', center: 35, width: 40, key: 8 }] }
    }
    return undefined
  }),
}))

const store = await import('../wlPresetStore')
const local = [{ id: 'p1', modality: 'CT', name: 'Liver', center: 80, width: 150, key: 9 }]

describe('window presets on the server (card 5.5)', () => {
  beforeEach(() => {
    calls.length = 0
    store.resetPresetStore()
    window.localStorage.clear()
  })

  it('the first time, this browser’s presets are sent up; nobody loses theirs', async () => {
    window.localStorage.setItem('telerad.wlPresets', JSON.stringify(local))
    server = { presets: [], saved: false }
    await store.syncPersonal()
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT'])
    expect(calls[1].body).toEqual([{ modality: 'CT', name: 'Liver', center: 80, width: 150, key: 9 }])
    expect(store.personalPresets()).toHaveLength(1)
  })

  it('once saved on the server, the server’s list wins (another computer’s changes arrive)', async () => {
    window.localStorage.setItem('telerad.wlPresets', JSON.stringify(local))
    server = { presets: [{ id: 's1', modality: 'MR', name: 'Spine', center: 300, width: 600, key: null }], saved: true }
    await store.syncPersonal()
    expect(calls.map((c) => c.method)).toEqual(['GET'])
    expect(store.personalPresets().map((p) => p.name)).toEqual(['Spine'])
    expect(JSON.parse(window.localStorage.getItem('telerad.wlPresets') ?? '[]')[0].name).toBe('Spine')
  })

  it('a study’s hospital presets are loaded once and kept per study', async () => {
    await store.loadHospitalPresets('study-1')
    await store.loadHospitalPresets('study-1')
    expect(calls.filter((c) => c.path === '/api/studies/study-1/wl-presets')).toHaveLength(1)
    expect(store.hospitalPresetsFor('study-1').map((p) => p.name)).toEqual(['Stroke'])
    expect(store.hospitalNameFor('study-1')).toBe('Demo General Hospital')
    expect(store.hospitalPresetsFor('other')).toEqual([])
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { path: string; method: string; body: unknown }[] = []
vi.mock('../api', () => ({
  api: vi.fn(async (path: string, opts: RequestInit = {}) => {
    const body = opts.body ? JSON.parse(String(opts.body)) : undefined
    calls.push({ path, method: opts.method ?? 'GET', body })
    if (path.endsWith('/measurements/batch')) {
      const b = body as { upserts: { id: string }[]; deletes: string[] }
      return { saved: b.upserts.map((u) => ({ ...u, mine: true })), deleted: b.deletes.length }
    }
    if (opts.method === 'PUT') return { ...(body as object), id: path.split('/').pop(), mine: true }
    return undefined
  }),
  apiBlob: vi.fn(),
}))

const { BATCH_WINDOW_MS, batchBody, deleteMeasurement, saveMeasurement } = await import('../studyAnnotations')

const body = (i: number) => ({ seriesInstanceUid: '1.2', sopInstanceUid: `1.2.${i}`, frameNumber: 1, toolName: 'Length', data: '{}', summary: null, location: `image ${i}`, groupId: 'g1' })

describe('measurement saves go together (card "measurement batch")', () => {
  beforeEach(() => { calls.length = 0; vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('239 copies made at once → one batch request with all of them', async () => {
    const all = Array.from({ length: 239 }, (_, i) => saveMeasurement('S', `m${i}`, body(i)))
    await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS + 1)
    const saved = await Promise.all(all)
    expect(calls).toHaveLength(1)
    expect(calls[0].path).toBe('/api/studies/S/measurements/batch')
    expect((calls[0].body as { upserts: unknown[] }).upserts).toHaveLength(239)
    expect(saved[17].id).toBe('m17')
  })

  it('one save alone still uses the single request', async () => {
    const p = saveMeasurement('S', 'one', body(1))
    await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS + 1)
    await p
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['PUT /api/studies/S/measurements/one'])
  })

  it('a delete right after a save of the same measurement waits for it (never lands first)', async () => {
    const a = saveMeasurement('S', 'x', body(1))
    const b = deleteMeasurement('S', 'x')
    await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS + 1)
    await a
    await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS + 1)
    await b
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE'])
  })

  it('saves and deletes of different measurements share one batch', () => {
    expect(batchBody([{ kind: 'save', id: 'a', body: body(1) }, { kind: 'delete', id: 'b' }]))
      .toEqual({ upserts: [{ id: 'a', ...body(1) }], deletes: ['b'] })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { url: string; method: string; body?: string; resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = []

vi.mock('../api', () => ({
  api: vi.fn((url: string, init?: { method?: string; body?: string }) => new Promise((resolve, reject) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body, resolve, reject })
  })),
  apiBlob: vi.fn(),
}))

import { BATCH_WINDOW_MS, deleteMeasurement, saveMeasurement } from '../studyAnnotations'

const body = {
  seriesInstanceUid: 's', sopInstanceUid: 'i', frameNumber: 1, toolName: 'Length', data: '{}',
  summary: 'Length 10.0 mm', location: 'AX, image 1',
}
// Saves wait a short window so several can go together (card "measurement batch").
const flush = () => new Promise((r) => setTimeout(r, BATCH_WINDOW_MS + 5))

describe('requests for one measurement run one after another (Bug 02)', () => {
  beforeEach(() => { calls.length = 0 })

  it('a second save of the same measurement waits for the first (two panes, same series)', async () => {
    const a = saveMeasurement('st', 'm1', body)
    const b = saveMeasurement('st', 'm1', body)
    await flush()
    expect(calls).toHaveLength(1)
    calls[0].resolve({ id: 'm1' })
    await a
    await flush()
    expect(calls).toHaveLength(2)
    calls[1].resolve({ id: 'm1' })
    await expect(b).resolves.toEqual({ id: 'm1' })
  })

  it('a delete waits for a save in flight, and a failed save does not block it', async () => {
    const save = saveMeasurement('st', 'm2', body)
    const del = deleteMeasurement('st', 'm2')
    await flush()
    expect(calls.map((c) => c.method)).toEqual(['PUT'])
    calls[0].reject(new Error('Unexpected error'))
    await expect(save).rejects.toThrow('Unexpected error')
    await flush()
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE'])
    calls[1].resolve(undefined)
    await expect(del).resolves.toBeUndefined()
  })

  it('different measurements are not held up by each other: they go together in one batch', async () => {
    void saveMeasurement('st', 'm3', body)
    void saveMeasurement('st', 'm4', body)
    await flush()
    expect(calls.map((c) => c.url)).toEqual(['/api/studies/st/measurements/batch'])
    expect(JSON.parse(calls[0].body ?? '{}').upserts.map((u: { id: string }) => u.id)).toEqual(['m3', 'm4'])
  })
})
